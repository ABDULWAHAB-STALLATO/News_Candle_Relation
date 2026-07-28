// shared/nc_multiselect.js

(function() {
    'use strict';

    window.NCMultiSelect = function(containerEl, opts) {
        this.container = containerEl;
        this.items = opts.items || [];
        this.onChange = opts.onChange || function() {};
        this.labelKey = opts.labelKey || 'label';
        this.valueKey = opts.valueKey || 'value';
        this.colorKey = opts.colorKey || null;
        this.selected = new Set();

        this._build();
        this._bindEvents();
    };

    NCMultiSelect.prototype._build = function() {
        var trigger = this.container.querySelector('.nc-multiselect-trigger');
        this.triggerBtn = trigger;
        this.labelEl = trigger.querySelector('.nc-multiselect-label');
        this.dropdown = this.container.querySelector('.nc-multiselect-dropdown');
        this.searchInput = this.container.querySelector('.nc-multiselect-search');
        this.optionsEl = this.container.querySelector('.nc-multiselect-options');

        this._renderOptions(this.items);
        this._updateLabel();
    };

    NCMultiSelect.prototype._renderOptions = function(items) {
        var self = this;
        this.optionsEl.innerHTML = '';

        items.forEach(function(item) {
            var val = item[self.valueKey];
            var label = item[self.labelKey];
            var color = self.colorKey ? item[self.colorKey] : null;

            var row = document.createElement('div');
            row.className = 'nc-multiselect-option';
            row.setAttribute('data-value', val);

            if (self.selected.has(val)) {
                row.classList.add('selected');
            }

            var cb = document.createElement('input');
            cb.type = 'checkbox';
            cb.checked = self.selected.has(val);
            cb.value = val;
            row.appendChild(cb);

            if (color) {
                var dot = document.createElement('span');
                dot.className = 'nc-ms-color';
                dot.style.background = color;
                row.appendChild(dot);
            }

            var lbl = document.createElement('span');
            lbl.className = 'nc-ms-label';
            lbl.textContent = label;
            row.appendChild(lbl);

            row.addEventListener('click', function(e) {
                e.preventDefault();
                cb.checked = !cb.checked;
                if (cb.checked) {
                    self.selected.add(val);
                    row.classList.add('selected');
                } else {
                    self.selected.delete(val);
                    row.classList.remove('selected');
                }
                self._updateLabel();
                self.onChange(self.getValues());
            });

            self.optionsEl.appendChild(row);
        });
    };

    NCMultiSelect.prototype._bindEvents = function() {
        var self = this;

        this.triggerBtn.addEventListener('click', function(e) {
            e.stopPropagation();
            var isOpen = self.dropdown.style.display !== 'none';
            self._closeAllDropdowns();
            if (!isOpen) {
                self.dropdown.style.display = 'flex';
                self.searchInput.value = '';
                self._renderOptions(self.items);
                self.searchInput.focus();
            }
        });

        this.searchInput.addEventListener('input', function() {
            var q = self.searchInput.value.toLowerCase();
            var filtered = self.items.filter(function(item) {
                return item[self.labelKey].toLowerCase().indexOf(q) !== -1;
            }.bind(self));
            self._renderOptions(filtered);
        });

        this.searchInput.addEventListener('click', function(e) {
            e.stopPropagation();
        });

        var actions = this.container.querySelectorAll('.nc-ms-action');
        actions.forEach(function(btn) {
            btn.addEventListener('click', function(e) {
                e.stopPropagation();
                var action = btn.getAttribute('data-action');
                if (action === 'selectall') {
                    self.selectAll();
                } else if (action === 'clear') {
                    self.clearAll();
                }
            });
        });

        document.addEventListener('click', function() {
            self.dropdown.style.display = 'none';
        });
    };

    NCMultiSelect.prototype._closeAllDropdowns = function() {
        document.querySelectorAll('.nc-multiselect-dropdown').forEach(function(d) {
            d.style.display = 'none';
        });
    };

    NCMultiSelect.prototype._updateLabel = function() {
        var count = this.selected.size;
        if (count === 0) {
            this.labelEl.textContent = 'All';
        } else if (count === this.items.length) {
            this.labelEl.textContent = 'All';
        } else if (count === 1) {
            var val = Array.from(this.selected)[0];
            var item = this.items.find(function(i) { return i[this.valueKey] === val; }.bind(this));
            this.labelEl.textContent = item ? item[this.labelKey] : val;
        } else {
            this.labelEl.textContent = count + ' selected';
        }
    };

    NCMultiSelect.prototype.getValues = function() {
        if (this.selected.size === 0 || this.selected.size === this.items.length) {
            return [];
        }
        return Array.from(this.selected);
    };

    NCMultiSelect.prototype.selectAll = function() {
        this.selected.clear();
        this.items.forEach(function(item) {
            this.selected.add(item[this.valueKey]);
        }.bind(this));
        this._renderOptions(this.items);
        this._updateLabel();
        this.onChange(this.getValues());
    };

    NCMultiSelect.prototype.clearAll = function() {
        this.selected.clear();
        this._renderOptions(this.items);
        this._updateLabel();
        this.onChange(this.getValues());
    };

    NCMultiSelect.prototype.setSelected = function(values) {
        this.selected.clear();
        var self = this;
        values.forEach(function(v) { self.selected.add(v); });
        this._renderOptions(this.items);
        this._updateLabel();
        this.onChange(this.getValues());
    };

    NCMultiSelect.prototype.setItems = function(items) {
        this.items = items;
        this.selected.clear();
        this._renderOptions(items);
        this._updateLabel();
    };

})();
