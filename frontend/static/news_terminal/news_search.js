// news_terminal/news_search.js

window.NewsSearch = class NewsSearch {
    constructor(searchInput, searchBtn, clearBtn) {
        this.searchInput = searchInput;
        this.searchBtn = searchBtn;
        this.clearBtn = clearBtn;
        this.onResults = null;

        this.searchBtn?.addEventListener('click', () => this._doSearch());
        this.searchInput?.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') this._doSearch();
        });
        this.clearBtn?.addEventListener('click', () => {
            this.searchInput.value = '';
            if (this.onResults) this.onResults(null);
        });
    }

    async _doSearch() {
        const q = this.searchInput?.value?.trim();
        if (!q) return;

        const asset = document.getElementById('newsAssetFilter')?.value || 'both';
        const impact = document.getElementById('newsImpactFilter')?.value || 'all';
        const category = document.getElementById('newsCategoryFilter')?.value || 'all';

        let url = `/api/news/search?q=${encodeURIComponent(q)}&asset=${asset}`;
        if (impact !== 'all') url += `&impact=${impact}`;
        if (category !== 'all') url += `&category=${category}`;

        try {
            const resp = await fetch(url);
            const data = await resp.json();
            if (data.ok && this.onResults) {
                this.onResults(data.data.news);
            }
        } catch (err) {
            console.error('Search failed:', err);
        }
    }
};
