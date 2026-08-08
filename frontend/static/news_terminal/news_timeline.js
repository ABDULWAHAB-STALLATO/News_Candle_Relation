// news_terminal/news_timeline.js

window.NewsTimeline = class NewsTimeline {
    constructor(calendarEl, monthLabelEl, statsEl) {
        this.calendarEl = calendarEl;
        this.monthLabelEl = monthLabelEl;
        this.statsEl = statsEl;

        const now = new Date();
        this.currentYear = now.getFullYear();
        this.currentMonth = now.getMonth() + 1;

        this.onDayClick = null;
        this._daysData = {};
        this.selectedDate = null;
        this._filtersProvider = null;

        this._initNavigation();
        this.loadTimeline();
    }

    setFiltersProvider(fn) {
        this._filtersProvider = fn || null;
    }

    _getFilters() {
        if (this._filtersProvider) {
            try { return this._filtersProvider() || {}; } catch (e) {}
        }
        return {};
    }

    _initNavigation() {
        document.getElementById('timelinePrevMonth')?.addEventListener('click', () => {
            this.currentMonth--;
            if (this.currentMonth < 1) { this.currentMonth = 12; this.currentYear--; }
            this.loadTimeline();
        });

        document.getElementById('timelineNextMonth')?.addEventListener('click', () => {
            this.currentMonth++;
            if (this.currentMonth > 12) { this.currentMonth = 1; this.currentYear++; }
            this.loadTimeline();
        });
    }

    goToDate(dateStr) {
        if (!dateStr) return;
        var parts = dateStr.split('-');
        this.currentYear = parseInt(parts[0]);
        this.currentMonth = parseInt(parts[1]);
        this.selectedDate = dateStr;
        this.loadTimeline();
    }

    async loadTimeline() {
        const filters = this._getFilters();
        const asset = filters.asset || 'both';
        const currency = filters.currency || 'all';
        const impact = filters.impact || 'all';
        const categories = (filters.categories || []).join(',');
        const sources = (filters.sources || []).join(',');

        this.monthLabelEl.textContent = new Date(this.currentYear, this.currentMonth - 1).toLocaleString('en-GB', {
            month: 'long', year: 'numeric'
        });

        let url = `/api/news/timeline/${this.currentYear}/${this.currentMonth}?asset=${asset}`;
        if (currency !== 'all') url += `&currency=${encodeURIComponent(currency)}`;
        if (impact !== 'all') url += `&impact=${encodeURIComponent(impact)}`;
        if (categories) url += `&category=${encodeURIComponent(categories)}`;
        if (sources) url += `&source=${encodeURIComponent(sources)}`;

        try {
            const resp = await fetch(url);
            const data = await resp.json();

            if (data.ok) {
                this._daysData = data.data.days || {};
                this._renderCalendar();
                this._renderStats(data.data);
            }
        } catch (err) {
            console.error('Timeline load failed:', err);
            this._renderEmptyCalendar();
        }
    }

    _renderCalendar() {
        const firstDay = new Date(this.currentYear, this.currentMonth - 1, 1).getDay();
        const daysInMonth = new Date(this.currentYear, this.currentMonth, 0).getDate();

        let html = '<div class="cal-grid">';
        ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].forEach(d => {
            html += `<div class="cal-header">${d}</div>`;
        });

        for (let i = 0; i < firstDay; i++) {
            html += '<div class="cal-cell cal-empty"></div>';
        }

        for (let day = 1; day <= daysInMonth; day++) {
            const d = String(day);
            const data = this._daysData[d];
            const total = data ? data.total : 0;
            const high = data ? data.high : 0;

            let heatClass = 'cal-heat-none';
            if (high >= 5) heatClass = 'cal-heat-high';
            else if (high >= 2) heatClass = 'cal-heat-med';
            else if (total >= 5) heatClass = 'cal-heat-low';
            else if (total > 0) heatClass = 'cal-heat-min';

            const isToday = (day === new Date().getDate() &&
                             this.currentMonth === new Date().getMonth() + 1 &&
                             this.currentYear === new Date().getFullYear());

            const dateStr = `${this.currentYear}-${String(this.currentMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
            const isSelected = this.selectedDate === dateStr;

            html += `<div class="cal-cell ${heatClass} ${isToday ? 'cal-today' : ''} ${isSelected ? 'cal-selected' : ''}" data-day="${day}">
                <div class="cal-day">${day}</div>
                ${total > 0 ? `<div class="cal-count">${total}</div>` : ''}
                ${high > 0 ? `<div class="cal-high">${high}!</div>` : ''}
            </div>`;
        }

        html += '</div>';
        this.calendarEl.innerHTML = html;

        this.calendarEl.querySelectorAll('.cal-cell[data-day]').forEach(cell => {
            cell.addEventListener('click', () => {
                const day = parseInt(cell.dataset.day);
                const dateStr = `${this.currentYear}-${String(this.currentMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
                this.selectedDate = dateStr;
                if (this.onDayClick) this.onDayClick(dateStr);

                this.calendarEl.querySelectorAll('.cal-cell').forEach(c => c.classList.remove('cal-selected'));
                cell.classList.add('cal-selected');
            });
        });
    }

    _renderEmptyCalendar() {
        this.calendarEl.innerHTML = '<div class="cal-empty-msg">Failed to load timeline data.</div>';
    }

    _renderStats(data) {
        this.statsEl.innerHTML = `
            <div class="timeline-stat">
                <span class="timeline-stat-value">${data.total_news}</span>
                <span class="timeline-stat-label">Total News</span>
            </div>
            <div class="timeline-stat">
                <span class="timeline-stat-value timeline-stat-high">${data.total_high_impact}</span>
                <span class="timeline-stat-label">High Impact</span>
            </div>
        `;
    }
};
