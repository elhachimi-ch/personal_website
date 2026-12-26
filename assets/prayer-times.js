// Prayer times from the sun's position, after the PrayTimes.org algorithm.
// PrayerTimes.compute(year, month, day, latitude, longitude, method) returns the
// five prayer times of that calendar day at that place, as timestamps (ms).
(function (root) {
    // Sun depression angles (degrees) for Fajr and Isha, and minutes added to a prayer.
    const METHODS = {
        mwl: { fajr: 18, isha: 17 },
        morocco: { fajr: 19, isha: 17, offsets: { dhuhr: 5, maghrib: 5 } },
        egypt: { fajr: 19.5, isha: 17.5 },
        isna: { fajr: 15, isha: 15 },
        karachi: { fajr: 18, isha: 18 }
    };

    const PRAYERS = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha'];
    const SUNSET_ANGLE = 0.833; // refraction + the sun's radius
    const ASR_SHADOW_FACTOR = 1; // shadow = object length + noon shadow

    const toRadians = (degrees) => degrees * Math.PI / 180;
    const toDegrees = (radians) => radians * 180 / Math.PI;
    const sin = (degrees) => Math.sin(toRadians(degrees));
    const cos = (degrees) => Math.cos(toRadians(degrees));
    const tan = (degrees) => Math.tan(toRadians(degrees));
    const fix = (value, range) => value - range * Math.floor(value / range);

    function julianDate(year, month, day) {
        if (month <= 2) {
            year -= 1;
            month += 12;
        }
        const a = Math.floor(year / 100);
        const b = 2 - a + Math.floor(a / 4);
        return Math.floor(365.25 * (year + 4716)) + Math.floor(30.6001 * (month + 1)) + day + b - 1524.5;
    }

    function sunPosition(julian) {
        const d = julian - 2451545.0;
        const g = fix(357.529 + 0.98560028 * d, 360);
        const q = fix(280.459 + 0.98564736 * d, 360);
        const l = fix(q + 1.915 * sin(g) + 0.020 * sin(2 * g), 360);
        const e = 23.439 - 0.00000036 * d;
        const rightAscension = toDegrees(Math.atan2(cos(e) * sin(l), cos(l))) / 15;

        return {
            declination: toDegrees(Math.asin(sin(e) * sin(l))),
            equation: q / 15 - fix(rightAscension, 24)
        };
    }

    function compute(year, month, day, latitude, longitude, methodName) {
        const method = METHODS[methodName] || METHODS.mwl;
        const julian = julianDate(year, month, day) - longitude / 360;

        const midDay = (portion) => fix(12 - sunPosition(julian + portion).equation, 24);

        // Hours (local solar time) at which the sun is `angle` degrees below the horizon,
        // before noon (direction -1) or after it (direction 1). NaN when it never gets there.
        function sunAngleTime(angle, portion, direction) {
            const declination = sunPosition(julian + portion).declination;
            const cosine = (-sin(angle) - sin(declination) * sin(latitude)) / (cos(declination) * cos(latitude));
            return midDay(portion) + direction * toDegrees(Math.acos(cosine)) / 15;
        }

        function asrTime(portion) {
            const declination = sunPosition(julian + portion).declination;
            const angle = -toDegrees(Math.atan(1 / (ASR_SHADOW_FACTOR + tan(Math.abs(latitude - declination)))));
            return sunAngleTime(angle, portion, 1);
        }

        let hours = { fajr: 5, sunrise: 6, dhuhr: 12, asr: 13, sunset: 18, isha: 18 };
        for (let pass = 0; pass < 2; pass++) {
            const portion = (name) => (Number.isFinite(hours[name]) ? hours[name] : 12) / 24;
            hours = {
                fajr: sunAngleTime(method.fajr, portion('fajr'), -1),
                sunrise: sunAngleTime(SUNSET_ANGLE, portion('sunrise'), -1),
                dhuhr: midDay(portion('dhuhr')),
                asr: asrTime(portion('asr')),
                sunset: sunAngleTime(SUNSET_ANGLE, portion('sunset'), 1),
                isha: sunAngleTime(method.isha, portion('isha'), 1)
            };
        }

        // High latitudes: twilight may never end. Cap Fajr and Isha at a share of the night.
        if (Number.isFinite(hours.sunrise) && Number.isFinite(hours.sunset)) {
            const night = fix(hours.sunrise - hours.sunset, 24);
            const fajrShare = method.fajr / 60 * night;
            const ishaShare = method.isha / 60 * night;
            if (!Number.isFinite(hours.fajr) || fix(hours.sunrise - hours.fajr, 24) > fajrShare) {
                hours.fajr = hours.sunrise - fajrShare;
            }
            if (!Number.isFinite(hours.isha) || fix(hours.isha - hours.sunset, 24) > ishaShare) {
                hours.isha = hours.sunset + ishaShare;
            }
        }
        hours.maghrib = hours.sunset;

        const midnightUtc = Date.UTC(year, month - 1, day);
        const offsets = method.offsets || {};
        const times = {};
        for (const prayer of PRAYERS) {
            if (!Number.isFinite(hours[prayer])) continue; // polar day or night
            const minutes = Math.round((hours[prayer] - longitude / 15) * 60) + (offsets[prayer] || 0);
            times[prayer] = midnightUtc + minutes * 60000;
        }
        return times;
    }

    root.PrayerTimes = { METHODS, PRAYERS, compute };
})(typeof window !== 'undefined' ? window : globalThis);
