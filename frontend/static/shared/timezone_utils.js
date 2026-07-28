// shared/timezone_utils.js

(function() {
    'use strict';

    // IANA timezone -> UTC offset in minutes (negative = west of UTC)
    // Computed at Jan 1 (standard time) for each zone
    var TZ_OFFSETS = {
        'UTC': 0, 'GMT': 0,
        'America/New_York': -300, 'America/Chicago': -360, 'America/Denver': -420,
        'America/Los_Angeles': -480, 'America/Anchorage': -540, 'Pacific/Honolulu': -600,
        'America/Phoenix': -420, 'America/Detroit': -300, 'America/Indiana/Indianapolis': -300,
        'America/Toronto': -300, 'America/Vancouver': -480, 'America/Edmonton': -420,
        'America/Winnipeg': -360, 'America/Halifax': -240, 'America/St_Johns': -210,
        'America/Sao_Paulo': -180, 'America/Argentina/Buenos_Aires': -180,
        'America/Mexico_City': -360, 'America/Bogota': -300, 'America/Lima': -300,
        'America/Santiago': -240, 'America/Caracas': -240,
        'Europe/London': 0, 'Europe/Dublin': 0, 'Europe/Lisbon': 0,
        'Europe/Paris': 60, 'Europe/Berlin': 60, 'Europe/Rome': 60,
        'Europe/Madrid': 60, 'Europe/Amsterdam': 60, 'Europe/Brussels': 60,
        'Europe/Vienna': 60, 'Europe/Zurich': 60, 'Europe/Stockholm': 60,
        'Europe/Copenhagen': 60, 'Europe/Oslo': 60, 'Europe/Helsinki': 120,
        'Europe/Warsaw': 60, 'Europe/Prague': 60, 'Europe/Budapest': 60,
        'Europe/Bucharest': 120, 'Europe/Athens': 120, 'Europe/Istanbul': 180,
        'Europe/Moscow': 180, 'Europe/Kiev': 120,
        'Asia/Dubai': 240, 'Asia/Karachi': 300, 'Asia/Kolkata': 330,
        'Asia/Colombo': 330, 'Asia/Dhaka': 360, 'Asia/Thimphu': 360,
        'Asia/Bangkok': 420, 'Asia/Ho_Chi_Minh': 420, 'Asia/Jakarta': 420,
        'Asia/Singapore': 480, 'Asia/Kuala_Lumpur': 480, 'Asia/Manila': 480,
        'Asia/Shanghai': 480, 'Asia/Hong_Kong': 480, 'Asia/Taipei': 480,
        'Asia/Seoul': 540, 'Asia/Tokyo': 540,
        'Australia/Perth': 480, 'Australia/Adelaide': 570, 'Australia/Darwin': 570,
        'Australia/Brisbane': 600, 'Australia/Sydney': 600, 'Australia/Melbourne': 600,
        'Pacific/Auckland': 720, 'Pacific/Fiji': 720,
        'Africa/Cairo': 120, 'Africa/Lagos': 60, 'Africa/Nairobi': 180,
        'Africa/Johannesburg': 120, 'Africa/Casablanca': 60,
        'Asia/Riyadh': 180, 'Asia/Tehran': 210, 'Asia/Baku': 240,
        'Asia/Tbilisi': 240, 'Asia/Yerevan': 240, 'Asia/Almaty': 360,
        'Asia/Tashkent': 360, 'Asia/Kathmandu': 345, 'Asia/Karachi': 300,
    };

    var _cachedOffset = null;

    function _detectTimezone() {
        try {
            return Intl.DateTimeFormat().resolvedOptions().timeZone;
        } catch(e) {
            return 'UTC';
        }
    }

    function _getOffsetMinutes(tz) {
        if (TZ_OFFSETS[tz] !== undefined) return TZ_OFFSETS[tz];
        try {
            var now = new Date();
            var jan = new Date(now.getFullYear(), 0, 1);
            var str = jan.toLocaleString('en-US', { timeZone: tz, timeZoneName: 'shortOffset' });
            var m = str.match(/GMT([+-]\d{1,2}(?::\d{2})?)/);
            if (m) {
                var parts = m[1].split(':');
                var h = parseInt(parts[0], 10);
                var min = parts.length > 1 ? parseInt(parts[1], 10) : 0;
                return h * 60 + (h >= 0 ? min : -min);
            }
        } catch(e) {}
        return 0;
    }

    function _formatOffset(totalMinutes) {
        var sign = totalMinutes >= 0 ? '+' : '-';
        var abs = Math.abs(totalMinutes);
        var h = Math.floor(abs / 60);
        var m = abs % 60;
        return sign + String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0');
    }

    window.NCTimezone = {
        _is12Hour: false,

        init: function() {
            var saved = null;
            try { saved = localStorage.getItem('nc_timezone'); } catch(e) {}
            var detected = _detectTimezone();

            var sel = document.getElementById('timezone');
            if (sel) {
                if (saved) {
                    sel.value = saved;
                } else {
                    var opt = Array.from(sel.options).find(function(o) { return o.value === detected; });
                    if (opt) {
                        sel.value = detected;
                    } else {
                        sel.value = 'UTC';
                    }
                    try { localStorage.setItem('nc_timezone', sel.value); } catch(e) {}
                }
            }

            try {
                var fmt = localStorage.getItem('nc_time_format');
                this._is12Hour = fmt === '12';
            } catch(e) {
                this._is12Hour = true;
            }
        },

        getTimezone: function() {
            var sel = document.getElementById('timezone');
            return (sel && sel.value) || 'UTC';
        },

        getOffsetString: function(tz) {
            return _formatOffset(_getOffsetMinutes(tz || this.getTimezone()));
        },

        getOffsetMinutes: function(tz) {
            return _getOffsetMinutes(tz || this.getTimezone());
        },

        is12Hour: function() {
            return this._is12Hour;
        },

        set12Hour: function(val) {
            this._is12Hour = val;
            try { localStorage.setItem('nc_time_format', val ? '12' : '24'); } catch(e) {}
        },

        formatTime: function(date, tz) {
            if (typeof date === 'number') date = new Date(date * 1000);
            else if (typeof date === 'string') date = new Date(date);
            return date.toLocaleString('en-US', {
                timeZone: tz || this.getTimezone(),
                hour: 'numeric', minute: '2-digit',
                hour12: this._is12Hour,
            });
        },

        formatDateTime: function(date, tz) {
            if (typeof date === 'number') date = new Date(date * 1000);
            else if (typeof date === 'string') date = new Date(date);
            return date.toLocaleString('en-GB', {
                timeZone: tz || this.getTimezone(),
                year: 'numeric', month: '2-digit', day: '2-digit',
                hour: '2-digit', minute: '2-digit',
                hour12: this._is12Hour,
            });
        },

        formatDateInTZ: function(date, tz) {
            if (typeof date === 'number') date = new Date(date * 1000);
            else if (typeof date === 'string') date = new Date(date);
            return date.toLocaleString('en-CA', {
                timeZone: tz || this.getTimezone(),
                year: 'numeric', month: '2-digit', day: '2-digit',
            });
        },

        toISO: function(date) {
            if (typeof date === 'string') return date;
            return date.toISOString();
        },

        parseISO: function(iso) {
            return new Date(iso);
        },

        unixToDateStr: function(unix) {
            return new Date(unix * 1000).toISOString().slice(0, 10);
        },
    };
})();
