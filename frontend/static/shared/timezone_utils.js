// shared/timezone_utils.js

window.NCTimezone = {
    formatInTZ(date, tz) {
        if (typeof date === 'number') {
            date = new Date(date * 1000);
        } else if (typeof date === 'string') {
            date = new Date(date);
        }
        return date.toLocaleString('en-GB', {
            timeZone: tz || 'UTC',
            year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', second: '2-digit',
            hour12: false,
        });
    },

    formatTimeInTZ(date, tz) {
        if (typeof date === 'number') date = new Date(date * 1000);
        else if (typeof date === 'string') date = new Date(date);
        return date.toLocaleString('en-GB', {
            timeZone: tz || 'UTC',
            hour: '2-digit', minute: '2-digit', hour12: false,
        });
    },

    getTimezone() {
        return document.getElementById('timezone')?.value || 'UTC';
    },

    toISO(date) {
        if (typeof date === 'string') return date;
        return date.toISOString();
    },

    parseISO(iso) {
        return new Date(iso);
    },

    unixToDateStr(unix) {
        return new Date(unix * 1000).toISOString().slice(0, 10);
    },
};
