(function () {
    const DEFAULT_SETTINGS = {
        mode: 'normal',
        genre: 'no',
        audio_name: '',
        animation_automation_time_interval: 3,
        celebration_when_click: false,
        adan: true,
        adan_method: 'mwl',
        adan_pause_after_minutes: 3,
        wisdom_hourly: true,
        wisdom_hourly_ping: true,
        frame_fuse: true
    };

    function parseBoolean(value) {
        const normalized = String(value).trim().toLowerCase();
        if (normalized === 'true') return true;
        if (normalized === 'false') return false;
        return null;
    }

    const VALID_MODES = new Set(['normal', 'celebrations', '7idad']);
    const ADAN_GENRES = ['adan', 'adan_sobh'];
    const AUDIOS_CSV_PATHS = ['assets/data/audios.csv', './assets/data/audios.csv', '/assets/data/audios.csv', '../assets/data/audios.csv'];

    function parseSettingYaml(text) {
        const settings = { ...DEFAULT_SETTINGS };

        for (const line of text.split('\n')) {
            const trimmed = line.trim();
            if (!trimmed || trimmed.startsWith('#')) continue;

            const separator = trimmed.indexOf(':');
            if (separator === -1) continue;

            const key = trimmed.slice(0, separator).trim();
            let value = trimmed.slice(separator + 1).trim();
            value = value.replace(/^["']|["']$/g, '');

            if (key === 'mode') {
                settings.mode = value.toLowerCase();
            } else if (key === 'genre') {
                settings.genre = value.toLowerCase();
            } else if (key === 'audio_name') {
                settings.audio_name = value;
            } else if (key === 'animation_automation_time_interval') {
                const parsed = Number(value);
                if (Number.isFinite(parsed) && parsed > 0) {
                    settings.animation_automation_time_interval = parsed;
                }
            } else if (key === 'celebration_when_click') {
                const parsed = parseBoolean(value);
                if (parsed !== null) {
                    settings.celebration_when_click = parsed;
                }
            } else if (key === 'adan') {
                const parsed = parseBoolean(value);
                if (parsed !== null) {
                    settings.adan = parsed;
                }
            } else if (key === 'adan_method') {
                settings.adan_method = value.toLowerCase();
            } else if (key === 'adan_pause_after_minutes') {
                const parsed = Number(value);
                if (value !== '' && Number.isFinite(parsed) && parsed >= 0) {
                    settings.adan_pause_after_minutes = parsed;
                }
            } else if (key === 'wisdom_hourly') {
                const parsed = parseBoolean(value);
                if (parsed !== null) {
                    settings.wisdom_hourly = parsed;
                }
            } else if (key === 'wisdom_hourly_ping') {
                const parsed = parseBoolean(value);
                if (parsed !== null) {
                    settings.wisdom_hourly_ping = parsed;
                }
            } else if (key === 'frame_fuse') {
                const parsed = parseBoolean(value);
                if (parsed !== null) {
                    settings.frame_fuse = parsed;
                }
            }
        }

        return settings;
    }

    function loadScript(src) {
        return new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.src = src;
            script.onload = resolve;
            script.onerror = reject;
            document.head.appendChild(script);
        });
    }

    function pickRandom(items) {
        if (!Array.isArray(items) || items.length === 0) {
            return null;
        }

        return items[Math.floor(Math.random() * items.length)];
    }

    function isFridayLocalTime(now = new Date()) {
        return now.getDay() === 5;
    }

    function extractYouTubeId(link) {
        if (typeof link !== 'string') {
            return '';
        }

        const match = link.trim().match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([\w-]{11})/);
        return match ? match[1] : '';
    }

    // The player's position is read every AUDIO_CHECK_MS and is itself a little late, so the jump over
    // a skipped part is made this many seconds before the part begins.
    const AUDIO_CHECK_MS = 250;
    const SKIP_LEAD_SECONDS = 0.75;

    // Reads the optional "skip" column: the parts of a track to jump over, in seconds, e.g. "95-101;240-246.5".
    // Returns the parts in order, overlapping ones joined, or null when the value cannot be read.
    function parseSkipRanges(raw) {
        const ranges = [];
        for (const part of raw.split(';').map(p => p.trim()).filter(Boolean)) {
            const match = part.match(/^(\d+(?:\.\d+)?)\s*-\s*(\d+(?:\.\d+)?)$/);
            if (!match) return null;

            const from = Number(match[1]);
            const to = Number(match[2]);
            if (to <= from) return null;
            ranges.push({ from, to });
        }

        ranges.sort((a, b) => a.from - b.from);
        const joined = [];
        for (const range of ranges) {
            const last = joined[joined.length - 1];
            if (last && range.from - SKIP_LEAD_SECONDS <= last.to) {
                last.to = Math.max(last.to, range.to);
            } else {
                joined.push(range);
            }
        }
        return joined;
    }

    // Where to jump to when the position is in (or about to enter) a skipped part, otherwise null.
    function skipTargetAt(track, seconds) {
        const range = track.skip.find(r => seconds >= r.from - SKIP_LEAD_SECONDS && seconds < r.to);
        return range ? range.to : null;
    }

    function parseAudiosCSV(text) {
        const lines = text.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
        if (!lines.length) return [];

        const header = lines[0].split(',').map(h => h.trim().toLowerCase());
        const columns = ['name', 'genre', 'link', 'start_time', 'end_time'].map(col => header.indexOf(col));
        if (columns.some(index => index === -1)) {
            console.warn('audios.csv is missing required columns (name, genre, link, start_time, end_time).');
            return [];
        }

        const [nameIndex, genreIndex, linkIndex, startIndex, endIndex] = columns;
        const skipIndex = header.indexOf('skip'); // optional column
        const tracks = [];

        for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split(',');
            const name = (cols[nameIndex] || '').trim();
            const genre = (cols[genreIndex] || '').trim().toLowerCase();
            const link = (cols[linkIndex] || '').trim();
            const startRaw = (cols[startIndex] || '').trim();
            const endRaw = (cols[endIndex] || '').trim();
            const skipRaw = skipIndex === -1 ? '' : (cols[skipIndex] || '').trim();
            let startTime = startRaw === '' ? 0 : Number(startRaw);
            // Empty end_time means play through to the video's natural end.
            const endTime = endRaw === '' ? null : Number(endRaw);
            const skip = parseSkipRanges(skipRaw);
            const videoId = extractYouTubeId(link);

            // A track that would start inside a skipped part starts right after it.
            if (skip) {
                const target = skipTargetAt({ skip }, startTime);
                if (target !== null) startTime = target;
            }

            // A row whose skip value cannot be read is left out: playing it would play the part it was meant to hide.
            if (!videoId || !skip || !Number.isFinite(startTime) || startTime < 0 || (endTime !== null && (!Number.isFinite(endTime) || endTime <= startTime))) {
                console.warn(`Skipping invalid audios.csv row: "${lines[i]}"`);
                continue;
            }

            tracks.push({ name, genre, link, videoId, start_time: startTime, end_time: endTime, skip });
        }

        return tracks;
    }

    async function loadAudiosCatalog() {
        for (const path of AUDIOS_CSV_PATHS) {
            try {
                const response = await fetch(path);
                if (!response.ok) {
                    continue;
                }

                return parseAudiosCSV(await response.text());
            } catch (error) {
                continue;
            }
        }

        console.warn('Could not load assets/data/audios.csv; audio disabled.');
        return [];
    }

    function resolveAudioSelection(settings, catalog) {
        if (isFridayLocalTime()) {
            const fridayTrack = pickRandom(catalog.filter(track => track.genre === 'din'));
            if (!fridayTrack) {
                return { enabled: false, genre: 'din' };
            }

            return { enabled: true, ...fridayTrack };
        }

        const audioName = typeof settings.audio_name === 'string' ? settings.audio_name.trim().toLowerCase() : '';
        if (audioName) {
            const namedTrack = catalog.find(track => track.name.toLowerCase() === audioName);
            if (namedTrack) {
                return { enabled: true, ...namedTrack };
            }
            console.warn(`No track named "${settings.audio_name}" found in audios.csv.`);
        }

        const genre = settings.genre;
        if (genre === 'no') {
            return { enabled: false, genre };
        }

        // The adan is only played at prayer times, never as random background music.
        const tracks = genre === 'random' ? catalog.filter(t => !ADAN_GENRES.includes(t.genre)) : catalog.filter(t => t.genre === genre);
        const track = pickRandom(tracks);
        if (!track) {
            return { enabled: false, genre };
        }

        return { enabled: true, ...track };
    }

    let ytApiPromise = null;

    function ensureYouTubeApiLoaded() {
        if (window.YT && window.YT.Player) {
            return Promise.resolve();
        }

        if (!ytApiPromise) {
            ytApiPromise = new Promise((resolve) => {
                const previousCallback = window.onYouTubeIframeAPIReady;
                window.onYouTubeIframeAPIReady = () => {
                    if (typeof previousCallback === 'function') previousCallback();
                    resolve();
                };
                loadScript('https://www.youtube.com/iframe_api').catch(() => resolve());
            });
        }

        return ytApiPromise;
    }

    const YOUTUBE_ERRORS = {
        2: 'invalid video id',
        5: 'the browser cannot play this video',
        100: 'the video was removed or is private',
        101: 'the owner does not allow playing it on other websites',
        150: 'the owner does not allow playing it on other websites',
        153: 'YouTube rejected the embed (open the site over http://, not file://)'
    };

    // Wraps the YouTube player in a small interface
    // (play/pause/mute/unmute/isMuted/isPlaying/isBuffering/isEnded/getCurrentTime/seekTo/reloadAt)
    // used by the loop, resume and button logic below.
    function createYouTubePlayer(selection, onEvent) {
        return new Promise((resolve, reject) => {
            if (!window.YT || !window.YT.Player) {
                reject(new Error('YouTube IFrame API unavailable'));
                return;
            }

            const stateNames = {
                [YT.PlayerState.PLAYING]: 'playing',
                [YT.PlayerState.PAUSED]: 'paused',
                [YT.PlayerState.ENDED]: 'ended',
                [YT.PlayerState.BUFFERING]: 'buffering'
            };

            const player = new YT.Player('siteAudioPlayer', {
                width: '2',
                height: '2',
                videoId: selection.videoId,
                playerVars: {
                    autoplay: 1,
                    mute: 1,
                    controls: 0,
                    disablekb: 1,
                    modestbranding: 1,
                    playsinline: 1,
                    rel: 0,
                    start: selection.start_time
                    // No native loop: it always restarts at 0. ENDED is handled by the controller to restart at start_time.
                },
                events: {
                    onReady: () => resolve({
                        play: () => player.playVideo(),
                        pause: () => player.pauseVideo(),
                        mute: () => player.mute(),
                        unmute: () => player.unMute(),
                        isMuted: () => player.isMuted(),
                        isPlaying: () => player.getPlayerState() === YT.PlayerState.PLAYING,
                        isBuffering: () => player.getPlayerState() === YT.PlayerState.BUFFERING,
                        isEnded: () => player.getPlayerState() === YT.PlayerState.ENDED,
                        getCurrentTime: () => player.getCurrentTime(),
                        seekTo: (seconds) => player.seekTo(seconds, true),
                        // Loads the video again at a position, playing or ready to play.
                        reloadAt: (seconds, play) => {
                            const video = { videoId: selection.videoId, startSeconds: seconds };
                            if (play) {
                                player.loadVideoById(video);
                            } else {
                                player.cueVideoById(video);
                            }
                        }
                    }),
                    onStateChange: (event) => onEvent(stateNames[event.data] || 'other'),
                    onError: (event) => onEvent('error', YOUTUBE_ERRORS[event.data] || `YouTube error ${event.data}`, event.data)
                }
            });
        });
    }

    const audioController = {
        player: null,
        selection: null,
        loopIntervalId: null,
        gestureListenersBound: false,
        buttonBound: false,
        visibilityBound: false,
        shouldBePlaying: false,
        failed: false,
        recovering: false,
        recoveries: 0,
        lastRecoveryAt: 0
    };

    function updateAudioBtn() {
        const audioBtn = document.getElementById('audioToggleBtn');
        const player = audioController.player;
        if (!audioBtn) return;

        if (adanController.playing) {
            audioBtn.hidden = false;
            audioBtn.textContent = '⏹';
            audioBtn.setAttribute('aria-label', 'Stop the adan');
            audioBtn.title = 'Stop the adan';
            return;
        }
        if (!player) return;

        const isPlaying = player.isPlaying();
        const isMuted = player.isMuted();

        if (!isPlaying) {
            audioBtn.textContent = '▶';
            audioBtn.setAttribute('aria-label', 'Play audio');
            audioBtn.title = 'Play audio';
        } else {
            audioBtn.textContent = isMuted ? '🔇' : '⏸';
            audioBtn.setAttribute('aria-label', isMuted ? 'Unmute audio' : 'Pause audio');
            audioBtn.title = isMuted ? 'Unmute audio' : 'Pause audio';
        }
    }

    function bindUnmuteOnGesture() {
        if (audioController.gestureListenersBound) return;
        audioController.gestureListenersBound = true;

        function unmuteOnGesture() {
            const player = audioController.player;
            if (player) {
                player.unmute();
                if (audioController.shouldBePlaying && !player.isPlaying()) {
                    player.play();
                }
            }
            updateAudioBtn();
            document.removeEventListener('click', unmuteOnGesture);
            document.removeEventListener('keydown', unmuteOnGesture);
            document.removeEventListener('touchstart', unmuteOnGesture);
            document.removeEventListener('scroll', unmuteOnGesture);
            document.removeEventListener('mousemove', unmuteOnGesture);
        }

        document.addEventListener('click', unmuteOnGesture, { once: true });
        document.addEventListener('keydown', unmuteOnGesture, { once: true });
        document.addEventListener('touchstart', unmuteOnGesture, { once: true });
        document.addEventListener('scroll', unmuteOnGesture, { once: true });
        document.addEventListener('mousemove', unmuteOnGesture, { once: true });
    }

    // Loop back to start_time (not 0) when the video reaches its natural end.
    function restartFromStartTime() {
        const player = audioController.player;
        const selection = audioController.selection;
        if (!player || !selection) return;
        player.seekTo(selection.start_time);
        if (audioController.shouldBePlaying) player.play();
    }

    // Unplayable track (removed, private, embedding disabled): stop retrying and hide the button.
    function disableAudio(reason) {
        const selection = audioController.selection;
        console.warn(`Audio "${selection ? selection.name : ''}" (${selection ? selection.link : ''}) cannot be played: ${reason}. Replace its link in assets/data/audios.csv.`);
        audioController.failed = true;
        audioController.shouldBePlaying = false;
        stopLoopCheck();
        const audioBtn = document.getElementById('audioToggleBtn');
        if (audioBtn) audioBtn.hidden = true;
    }

    // Error 5 is a hiccup of YouTube's own player (seen some seconds into a pause), not a dead link:
    // the track is loaded again where it was, a little later each time.
    const RECOVERABLE_YOUTUBE_ERROR = 5;
    const MAX_RECOVERIES_PER_MINUTE = 3;
    const RECOVERY_DELAY_MS = 2000;

    function handlePlayerEvent(type, detail, errorCode) {
        const player = audioController.player;

        if (type === 'error') {
            if (audioController.recovering) return; // the same hiccup, reported again

            if (Date.now() - audioController.lastRecoveryAt > 60000) audioController.recoveries = 0;
            const canRecover = errorCode === RECOVERABLE_YOUTUBE_ERROR && player
                && audioController.recoveries < MAX_RECOVERIES_PER_MINUTE;
            if (!canRecover) {
                disableAudio(detail);
                return;
            }

            audioController.recovering = true;
            audioController.recoveries++;
            audioController.lastRecoveryAt = Date.now();
            const position = player.getCurrentTime() || audioController.selection.start_time;
            console.warn(`Audio "${audioController.selection.name}" hit a YouTube player error; loading it again (attempt ${audioController.recoveries}).`);
            setTimeout(() => {
                audioController.recovering = false;
                player.reloadAt(position, audioController.shouldBePlaying);
            }, RECOVERY_DELAY_MS * audioController.recoveries);
            return;
        }

        if (!player) return;

        if (type === 'ended') {
            restartFromStartTime();
        } else if (type === 'paused' && audioController.shouldBePlaying) {
            player.play();
        }
        updateAudioBtn();
    }

    function startLoopCheck() {
        stopLoopCheck();
        audioController.loopIntervalId = setInterval(() => {
            const player = audioController.player;
            const selection = audioController.selection;
            if (!player || !selection) return;

            // Keep the button label in sync: YouTube's isMuted() lags behind unMute(), and some state
            // changes (e.g. unmute) don't fire a player event.
            updateAudioBtn();

            // The adan has priority: music that was still loading when it was paused may start anyway.
            if (adanController.resumeMusic && player.isPlaying()) {
                player.pause();
                return;
            }

            if (player.isEnded()) {
                restartFromStartTime();
                return;
            }
            if (audioController.shouldBePlaying && !player.isPlaying() && !player.isBuffering()) {
                player.play();
                return;
            }

            if (!player.isPlaying()) return;

            const seconds = player.getCurrentTime();
            const skipTo = skipTargetAt(selection, seconds);
            const pastEnd = selection.end_time !== null
                && (seconds >= selection.end_time || (skipTo !== null && skipTo >= selection.end_time));
            if (pastEnd) {
                player.seekTo(selection.start_time);
            } else if (skipTo !== null) {
                // A part listed in the track's "skip" column: jump over it.
                player.seekTo(skipTo);
            }
        }, AUDIO_CHECK_MS);
    }

    function stopLoopCheck() {
        if (audioController.loopIntervalId !== null) {
            clearInterval(audioController.loopIntervalId);
            audioController.loopIntervalId = null;
        }
    }

    function bindAudioButton() {
        if (audioController.buttonBound) return;
        audioController.buttonBound = true;

        const audioBtn = document.getElementById('audioToggleBtn');
        if (!audioBtn) return;

        audioBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            if (adanController.playing) {
                adanController.stop();
                return;
            }

            const player = audioController.player;
            if (!player) return;

            if (player.isPlaying()) {
                audioController.shouldBePlaying = false;
                player.pause();
            } else {
                clearTimeout(adanController.resumeMusicTimerId);
                adanController.resumeMusic = false;
                audioController.shouldBePlaying = true;
                player.unmute();
                player.play();
            }
            updateAudioBtn();
        });
    }

    // Browsers can force-pause playback in background tabs; resume as soon as it's visible again.
    function bindVisibilityResume() {
        if (audioController.visibilityBound) return;
        audioController.visibilityBound = true;

        document.addEventListener('visibilitychange', () => {
            const player = audioController.player;
            if (!document.hidden && audioController.shouldBePlaying && player && !player.isPlaying()) {
                player.play();
            }
        });
    }

    async function configurePlayer(selection) {
        const audioBtn = document.getElementById('audioToggleBtn');

        if (!selection.enabled) {
            audioController.shouldBePlaying = false;
            if (audioController.player) {
                audioController.player.pause();
            }
            stopLoopCheck();
            if (audioBtn) audioBtn.hidden = true;
            return;
        }

        audioController.selection = selection;
        audioController.shouldBePlaying = true;

        try {
            await ensureYouTubeApiLoaded();
            audioController.player = await createYouTubePlayer(selection, handlePlayerEvent);
        } catch (error) {
            console.warn('Could not start the audio player; audio disabled.', error);
            audioController.shouldBePlaying = false;
            if (audioBtn) audioBtn.hidden = true;
            return;
        }

        // The player may have reported an error while it was starting up.
        if (audioController.failed) return;

        if (audioBtn) audioBtn.hidden = false;
        bindAudioButton();

        // Start muted so browsers allow autoplay; the first user gesture unmutes.
        // When an adan is being announced, the music waits for it instead.
        if (adanController.busy) pauseMusicForAdan();
        const player = audioController.player;
        player.mute();
        player.seekTo(selection.start_time);
        if (audioController.shouldBePlaying) {
            player.play();
        } else {
            player.pause();
        }
        bindUnmuteOnGesture();
        bindVisibilityResume();
        startLoopCheck();
        updateAudioBtn();
    }

    // ---- Adan ----
    // When a prayer time enters at the visitor's location, the adan plays once and a wisdom (hadith or proverb)
    // is shown with it. The adan has priority: background music stops at once and stays quiet until a few minutes after it.
    // The same modal also opens with a wisdom at the start of every hour, with a ping instead of the adan.

    const WISDOMS_PATH = 'assets/data/wisdom.json';
    const HOUR_START_GRACE_MS = 2 * 60 * 1000; // how long after the start of an hour its wisdom may still show
    const PRAYER_NAMES = {
        sobh: ['Sobh', 'الصبح'],
        dhuhr: ['Dhuhr', 'الظهر'],
        asr: ['Asr', 'العصر'],
        maghrib: ['Maghrib', 'المغرب'],
        isha: ['Isha', 'العشاء']
    };
    const ADAN_GRACE_MS = 10 * 60 * 1000; // how long after a prayer time the adan may still start
    const ADAN_PRIORITY_WAIT_MS = 3000; // how long the music waits at page load to know if it is a prayer time
    const LOCATION_CACHE_KEY = 'adanLocation';
    const LOCATION_CACHE_MS = 12 * 60 * 60 * 1000;
    const LOCATION_LOOKUP_TIMEOUT_MS = 5000;
    const TIMEZONE_CITIES_PATH = 'assets/data/timezone_cities.json';
    const CITY_CHOICE_KEY = 'adanCity';

    const adanController = {
        tracks: [],
        sobhTracks: [],
        method: 'mwl',
        location: null,
        schedule: [],
        scheduleDay: '',
        lastEntered: 0,
        preview: null, // 'test' or a prayer, when the address asks for a preview (?adan=...)
        busy: false, // from the announcement of a prayer to the end of its adan
        playing: false,
        player: null,
        stop: () => {},
        resumeMusic: false,
        resumeMusicDelayMs: 3 * 60 * 1000, // quiet time between the end of the adan and the music
        resumeMusicTimerId: null,
        gestures: 0 // clicks, taps and key presses seen so far
    };

    const wait = (ms) => new Promise(resolve => setTimeout(resolve, ms));

    // The hadiths and proverbs: [{ "type": "hadith", "text": "...", "translation": "...", "source": "..." }, ...]
    // Read once, for the adan and for the start of every hour.
    let wisdoms = [];
    let wisdomsRequest = null;
    function loadWisdoms() {
        if (!wisdomsRequest) {
            wisdomsRequest = (async () => {
                try {
                    const response = await fetch(WISDOMS_PATH);
                    if (!response.ok) throw new Error(`HTTP ${response.status}`);

                    const entries = await response.json();
                    if (!Array.isArray(entries)) throw new Error('not a list');

                    const field = (entry, name) => (typeof entry[name] === 'string' ? entry[name].trim() : '');
                    wisdoms = entries
                        .filter(entry => entry && typeof entry === 'object')
                        .map(entry => ({
                            type: field(entry, 'type'),
                            text: field(entry, 'text'),
                            translation: field(entry, 'translation'),
                            source: field(entry, 'source')
                        }))
                        .filter(wisdom => wisdom.text);
                } catch (error) {
                    console.warn(`Could not load ${WISDOMS_PATH}; no wisdom will be shown.`, error);
                }
            })();
        }
        return wisdomsRequest;
    }

    // A value given in the address (?adan=test), also read after the page hash (#home?adan=test),
    // where it is easy to type it by mistake.
    function addressParameter(name) {
        return new URLSearchParams(window.location.search).get(name)
            || new URLSearchParams(window.location.hash.split('?')[1] || '').get(name);
    }

    // Minutes ahead of UTC that a time zone is right now.
    function timeZoneOffsetMinutes(timeZone) {
        const minute = Math.floor(Date.now() / 60000) * 60000;
        const parts = {};
        new Intl.DateTimeFormat('en-US', {
            timeZone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric'
        }).formatToParts(minute).forEach(part => { parts[part.type] = Number(part.value); });

        return (Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute) - minute) / 60000;
    }

    // City-level position from the visitor's IP address: no permission prompt, and precise enough for prayer times.
    // Includes the time zone of that place, to check it against this device's clock.
    async function lookUpLocationByIp() {
        const services = [
            {
                url: 'https://get.geojs.io/v1/ip/geo.json',
                read: data => ({ lat: Number(data.latitude), lng: Number(data.longitude), timeZone: data.timezone, city: data.city })
            },
            {
                url: 'https://ipwho.is/?fields=success,latitude,longitude,timezone,city',
                read: data => ({ lat: Number(data.latitude), lng: Number(data.longitude), timeZone: data.timezone && data.timezone.id, city: data.city })
            }
        ];

        for (const service of services) {
            try {
                const response = await fetch(service.url, { signal: AbortSignal.timeout(LOCATION_LOOKUP_TIMEOUT_MS) });
                if (!response.ok) continue;

                const place = service.read(await response.json());
                if (Number.isFinite(place.lat) && Number.isFinite(place.lng) && (place.lat !== 0 || place.lng !== 0)) {
                    return place;
                }
            } catch (error) {
                continue;
            }
        }

        return null;
    }

    const deviceTimeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
    const cityNameOf = (timeZone) => timeZone.split('/').pop().replace(/_/g, ' '); // Asia/Hong_Kong -> Hong Kong

    // The reference city of every time zone: { "Africa/Casablanca": [latitude, longitude], ... }
    let timeZoneCitiesRequest = null;
    function loadTimeZoneCities() {
        if (!timeZoneCitiesRequest) {
            timeZoneCitiesRequest = fetch(TIMEZONE_CITIES_PATH).then((response) => {
                if (!response.ok) throw new Error(`HTTP ${response.status}`);
                return response.json();
            });
            timeZoneCitiesRequest.catch(() => { timeZoneCitiesRequest = null; }); // asked again next time
        }
        return timeZoneCitiesRequest;
    }

    // The reference city of this device's time zone (e.g. Africa/Casablanca -> Casablanca).
    async function lookUpLocationByTimeZone() {
        const timeZone = deviceTimeZone();
        try {
            const city = (await loadTimeZoneCities())[timeZone];
            if (city) return { lat: city[0], lng: city[1], city: cityNameOf(timeZone), zone: timeZone };
            console.warn(`No city known for the time zone "${timeZone}"; adan disabled.`);
        } catch (error) {
            console.warn(`Could not load ${TIMEZONE_CITIES_PATH}; adan disabled.`, error);
        }
        return null;
    }

    // The city the visitor picked in the adan modal, for as long as the device stays in the same time zone.
    function readCityChoice() {
        try {
            const choice = JSON.parse(localStorage.getItem(CITY_CHOICE_KEY));
            if (choice && choice.deviceZone === deviceTimeZone() && Number.isFinite(choice.lat) && Number.isFinite(choice.lng)) {
                return choice;
            }
        } catch (error) {
            // No usable choice.
        }
        return null;
    }

    // The visitor's own choice comes first. Otherwise their clock is the reference:
    // the network location is only used when it agrees with it.
    async function resolveVisitorLocation() {
        const choice = readCityChoice();
        if (choice) return choice;

        const localOffset = -new Date().getTimezoneOffset();

        try {
            const cached = JSON.parse(localStorage.getItem(LOCATION_CACHE_KEY));
            if (cached && cached.offset === localOffset && Date.now() - cached.savedAt < LOCATION_CACHE_MS) {
                return cached;
            }
        } catch (error) {
            // No usable cache.
        }

        const place = await lookUpLocationByIp();
        let placeMatchesClock = Boolean(place);
        try {
            if (place && place.timeZone) placeMatchesClock = timeZoneOffsetMinutes(place.timeZone) === localOffset;
        } catch (error) {
            // Unknown time zone name: keep the location.
        }

        // No answer, or a VPN or proxy that puts the IP address in another time zone:
        // fall back to the city of the time zone this device is set to.
        if (!placeMatchesClock) return lookUpLocationByTimeZone();

        const location = {
            lat: Math.round(place.lat * 100) / 100,
            lng: Math.round(place.lng * 100) / 100,
            city: typeof place.city === 'string' ? place.city : '',
            offset: localOffset,
            savedAt: Date.now()
        };
        try {
            localStorage.setItem(LOCATION_CACHE_KEY, JSON.stringify(location));
        } catch (error) {
            // Storage unavailable: look it up again next time.
        }
        return location;
    }

    // The calculation method and the visitor's location, worked out once for the adan and for the frame fuse.
    let prayerTimesRequest = null;
    function preparePrayerTimes(settings) {
        if (!prayerTimesRequest) {
            prayerTimesRequest = (async () => {
                if (window.PrayerTimes.METHODS[settings.adan_method]) {
                    adanController.method = settings.adan_method;
                } else {
                    console.warn(`Unknown adan_method "${settings.adan_method}"; falling back to mwl.`);
                }
                adanController.location = await resolveVisitorLocation();
            })();
        }
        return prayerTimesRequest;
    }

    // Prayer times of yesterday, today and tomorrow on the visitor's calendar, oldest first.
    function buildPrayerSchedule(now) {
        const { lat, lng } = adanController.location;
        const entries = [];

        for (let dayOffset = -1; dayOffset <= 1; dayOffset++) {
            const day = new Date(now);
            day.setDate(day.getDate() + dayOffset);
            const times = window.PrayerTimes.compute(day.getFullYear(), day.getMonth() + 1, day.getDate(), lat, lng, adanController.method);
            for (const prayer of Object.keys(times)) {
                entries.push({ prayer, time: times[prayer] });
            }
        }

        return entries.sort((a, b) => a.time - b.time);
    }

    // The prayer that entered last at the visitor's location (the last `prayer`, when one is named).
    function lastEnteredPrayer(prayer) {
        if (!adanController.location) return null;
        const now = Date.now();
        return buildPrayerSchedule(new Date())
            .filter(entry => entry.time <= now && (!prayer || entry.prayer === prayer))
            .pop() || null;
    }

    function checkPrayerTime() {
        if (!adanController.location) return;

        const now = new Date();
        const dayKey = now.toDateString();
        if (adanController.scheduleDay !== dayKey) {
            adanController.schedule = buildPrayerSchedule(now);
            adanController.scheduleDay = dayKey;
        }

        const entered = adanController.schedule.filter(entry => entry.time <= now.getTime()).pop();
        if (!entered || entered.time <= adanController.lastEntered) return;

        adanController.lastEntered = entered.time;
        // Skip a prayer time that passed while the device was asleep.
        if (now.getTime() - entered.time <= ADAN_GRACE_MS) {
            announcePrayer(entered);
        }
    }

    // Background music makes way for the adan, from the announcement until a moment after the adan ends.
    function pauseMusicForAdan() {
        clearTimeout(adanController.resumeMusicTimerId);
        if (!audioController.shouldBePlaying) return; // no music, or paused by the visitor

        adanController.resumeMusic = true;
        audioController.shouldBePlaying = false;
        if (audioController.player) audioController.player.pause();
        updateAudioBtn();
    }

    // The music stops, the wisdom shows and the adan starts, all at once. Where the browser refuses
    // to play sound before the visitor's first click, the adan starts at that click (until `soundDeadline`).
    function announcePrayer(entry, soundDeadline = entry.time + ADAN_GRACE_MS) {
        if (adanController.busy) return;
        adanController.busy = true;
        pauseMusicForAdan();
        showWisdom(entry);

        // The Sobh adan has its own wording, so it gets its own tracks when there are any.
        const useSobhTracks = entry.prayer === 'sobh' && adanController.sobhTracks.length > 0;
        playAdan([...(useSobhTracks ? adanController.sobhTracks : adanController.tracks)], soundDeadline);
    }

    // Plays a random track of the queue once; an unplayable one makes way for the next.
    async function playAdan(queue, soundDeadline) {
        const track = queue.splice(Math.floor(Math.random() * queue.length), 1)[0];
        const container = document.getElementById('adanAudioPlayer');

        await ensureYouTubeApiLoaded();
        if (!track || !container || !window.YT || !window.YT.Player) {
            finishAdan();
            return;
        }

        let done = false;
        let started = false;
        let gesturesAtLastTry = adanController.gestures;
        let watchIntervalId = null;

        function end(tryNextTrack) {
            if (done) return;
            done = true;
            clearInterval(watchIntervalId);
            try {
                adanController.player.destroy();
            } catch (error) {
                // The player was still loading.
            }
            adanController.player = null;
            adanController.playing = false;

            const audioBtn = document.getElementById('audioToggleBtn');
            if (audioBtn) audioBtn.hidden = !audioController.player || audioController.failed;
            updateAudioBtn();

            if (tryNextTrack) {
                playAdan(queue, soundDeadline);
            } else {
                finishAdan();
            }
        }

        const mount = document.createElement('div');
        container.replaceChildren(mount);

        adanController.playing = true;
        adanController.stop = () => end(false);
        adanController.player = new YT.Player(mount, {
            width: '2',
            height: '2',
            videoId: track.videoId,
            playerVars: { autoplay: 1, controls: 0, disablekb: 1, playsinline: 1, rel: 0, start: track.start_time },
            events: {
                onReady: (event) => {
                    event.target.unMute();
                    event.target.setVolume(100);
                    event.target.playVideo();
                },
                onStateChange: (event) => {
                    if (event.data === YT.PlayerState.PLAYING) {
                        started = true;
                    } else if (event.data === YT.PlayerState.ENDED) {
                        end(false);
                    }
                },
                onError: (event) => {
                    console.warn(`Adan "${track.name}" (${track.link}) cannot be played: ${YOUTUBE_ERRORS[event.data] || `YouTube error ${event.data}`}. Replace its link in assets/data/audios.csv.`);
                    end(true);
                }
            }
        });
        updateAudioBtn();

        watchIntervalId = setInterval(() => {
            const player = adanController.player;
            const ready = player && typeof player.getPlayerState === 'function';

            if (!started) {
                if (Date.now() > soundDeadline) {
                    end(false); // too late for this prayer
                } else if (ready && adanController.gestures !== gesturesAtLastTry) {
                    // The browser refused to play sound before the visitor's first click: try again at each one.
                    gesturesAtLastTry = adanController.gestures;
                    player.playVideo();
                }
            } else if (track.end_time !== null && player.getCurrentTime() >= track.end_time) {
                end(false);
            } else if (player.getPlayerState() === YT.PlayerState.PAUSED) {
                player.playVideo(); // paused by the browser, e.g. in a background tab
            }
        }, 500);
    }

    // The adan is over (or could not play): the music comes back after a quiet moment.
    function finishAdan() {
        adanController.busy = false;
        if (adanController.resumeMusic) {
            adanController.resumeMusicTimerId = setTimeout(resumeMusicAfterAdan, adanController.resumeMusicDelayMs);
        }
    }

    // Opens the modal with a random hadith or proverb, for the prayer that entered (`entry`) or, without one,
    // for the hour that started at `hourStart`. It stays until it is dismissed, whatever the adan does.
    // Returns whether the modal shows.
    function showWisdom(entry, hourStart = Date.now()) {
        const dialog = document.getElementById('adanDialog');
        const wisdom = pickRandom(wisdoms);
        if (!wisdom || !dialog || typeof dialog.showModal !== 'function') return false;

        dialog.dataset.kind = entry ? 'prayer' : 'hour';
        document.getElementById('adanDialogLabel').textContent = entry ? 'Prayer time' : 'Wisdom of the hour';
        document.getElementById('adanPlace').hidden = !entry;
        if (entry) {
            showPrayerTitle(entry);
            showPlace();
        } else {
            document.getElementById('adanDialogTitle').textContent = formatClockTime(hourStart);
        }

        const fields = {
            adanWisdomType: wisdom.type,
            adanWisdomText: wisdom.text,
            adanWisdomTranslation: wisdom.translation,
            adanWisdomSource: wisdom.source
        };
        for (const [id, value] of Object.entries(fields)) {
            const element = document.getElementById(id);
            element.textContent = value;
            element.hidden = !value;
        }
        // Arabic text gets the Arabic font; anything else keeps the site font.
        const textElement = document.getElementById('adanWisdomText');
        if (/[\u0600-\u06FF]/.test(wisdom.text)) {
            textElement.lang = 'ar';
        } else {
            textElement.removeAttribute('lang');
        }

        // Still open since the previous prayer or hour: it now shows this one.
        if (!dialog.open) dialog.showModal();
        return true;
    }

    // "7:02 PM", on the visitor's clock.
    function formatClockTime(time) {
        return new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }

    // "Isha · العشاء · 7:02 PM", on the visitor's clock.
    function showPrayerTitle(entry) {
        const [prayerName, prayerNameArabic] = PRAYER_NAMES[entry.prayer];
        const arabicName = document.createElement('bdi');
        arabicName.lang = 'ar';
        arabicName.textContent = prayerNameArabic;
        document.getElementById('adanDialogTitle').replaceChildren(`${prayerName} · `, arabicName, ` · ${formatClockTime(entry.time)}`);
    }

    // Says which city the times are for, next to the control that changes it.
    function showPlace() {
        const name = document.getElementById('adanPlaceName');
        const button = document.getElementById('adanPlaceChange');
        const select = document.getElementById('adanPlaceSelect');
        if (!name || !button || !select) return;

        const city = adanController.location && adanController.location.city;
        name.textContent = city ? `Times for ${city}` : '';
        button.textContent = city ? 'Change city' : 'Choose your city';
        button.hidden = false;
        select.hidden = true;
    }

    // The network only gives a guess of where the visitor is, and behind a VPN the main city of their time zone
    // stands in (Shanghai for somebody in Hong Kong). The visitor can pick the right city among those that
    // share their clock; the browser remembers it.
    function bindCityChoice() {
        const button = document.getElementById('adanPlaceChange');
        const select = document.getElementById('adanPlaceSelect');
        if (!button || !select) return;

        let cities = {};
        button.addEventListener('click', async () => {
            try {
                cities = await loadTimeZoneCities();
            } catch (error) {
                console.warn(`Could not load ${TIMEZONE_CITIES_PATH}; the city cannot be changed.`, error);
                return;
            }

            const offset = -new Date().getTimezoneOffset();
            const known = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : Object.keys(cities);
            const zones = known
                .filter((zone) => {
                    try {
                        return Boolean(cities[zone]) && !zone.startsWith('Antarctica/') && timeZoneOffsetMinutes(zone) === offset;
                    } catch (error) {
                        return false; // a time zone this browser does not know
                    }
                })
                .sort((a, b) => cityNameOf(a).localeCompare(cityNameOf(b)));

            const current = adanController.location && adanController.location.zone;
            const placeholder = new Option('Choose a city…', '', true, !zones.includes(current));
            placeholder.disabled = true;
            select.replaceChildren(placeholder, ...zones.map(zone => new Option(cityNameOf(zone), zone, false, zone === current)));
            button.hidden = true;
            select.hidden = false;
            select.focus();
        });

        select.addEventListener('change', () => {
            if (cities[select.value]) chooseCity(select.value, cities[select.value]);
        });
    }

    function chooseCity(zone, coordinates) {
        const location = { lat: coordinates[0], lng: coordinates[1], city: cityNameOf(zone), zone, deviceZone: deviceTimeZone() };
        try {
            localStorage.setItem(CITY_CHOICE_KEY, JSON.stringify(location));
        } catch (error) {
            // Storage unavailable: the choice holds for this visit only.
        }

        adanController.location = location;
        adanController.scheduleDay = ''; // the schedule is built again for this city
        adanController.lastEntered = Date.now(); // only the prayers to come are announced there

        const preview = adanController.preview;
        const entered = lastEnteredPrayer(preview && preview !== 'test' ? preview : '');
        if (entered) showPrayerTitle(entered);
        showPlace();
        if (fuse.frame) tickFuse(); // the fuse burns for the prayer times of this city

        // An adan that started for the other city stops when it is not a prayer time in this one.
        if (!preview && adanController.playing && !(entered && Date.now() - entered.time <= ADAN_GRACE_MS)) {
            adanController.stop();
        }
    }

    function resumeMusicAfterAdan() {
        if (!adanController.resumeMusic || adanController.playing) return;
        adanController.resumeMusic = false;

        const player = audioController.player;
        if (player && !audioController.failed) {
            audioController.shouldBePlaying = true;
            player.play();
            updateAudioBtn();
        }
    }

    async function initAdan(settings, catalog) {
        if (!settings.adan) return;

        if (!window.PrayerTimes) {
            console.warn('assets/prayer-times.js is not loaded; adan disabled.');
            return;
        }

        adanController.tracks = catalog.filter(track => track.genre === 'adan');
        adanController.sobhTracks = catalog.filter(track => track.genre === 'adan_sobh');
        if (!adanController.tracks.length && !adanController.sobhTracks.length) {
            console.warn('No "adan" tracks in audios.csv; adan disabled.');
            return;
        }

        await loadWisdoms();
        bindAudioButton();
        bindCityChoice();

        for (const type of ['pointerup', 'keydown']) {
            window.addEventListener(type, () => { adanController.gestures++; }, { capture: true, passive: true });
        }

        adanController.resumeMusicDelayMs = settings.adan_pause_after_minutes * 60 * 1000;
        await preparePrayerTimes(settings);

        // Preview without waiting for a prayer time: ?adan=test announces the prayer that entered last,
        // ?adan=sobh (or dhuhr, asr, maghrib, isha) a given one.
        const preview = addressParameter('adan');
        const entered = lastEnteredPrayer();
        if (preview === 'test' || (preview && Object.hasOwn(PRAYER_NAMES, preview))) {
            adanController.preview = preview;
            const entry = lastEnteredPrayer(preview === 'test' ? '' : preview)
                || { prayer: preview === 'test' ? 'dhuhr' : preview, time: Date.now() };
            announcePrayer(entry, Date.now() + ADAN_GRACE_MS);
        } else if (entered && Date.now() - entered.time <= ADAN_GRACE_MS) {
            // The page opens just after a prayer time entered: the adan comes first.
            announcePrayer(entered);
        }

        // From here on, prayer times are announced as they enter (once a location is known).
        adanController.lastEntered = Date.now();
        setInterval(checkPrayerTime, 1000);
    }

    // ---- Wisdom of the hour ----
    // At the start of every hour on the visitor's clock, the modal opens with a random wisdom, until it is
    // dismissed. A ping is heard with it, over the music, which keeps playing. A prayer being announced keeps
    // the modal for itself.
    async function initHourlyWisdom(settings) {
        if (!settings.wisdom_hourly) return;

        await loadWisdoms();
        if (!wisdoms.length) return;

        const startOfHour = (date) => new Date(date).setMinutes(0, 0, 0);
        let lastHour = startOfHour(new Date()); // the hour the page opened in is not announced

        const announceHour = (hour) => {
            if (adanController.busy || !showWisdom(null, hour)) return;
            if (!settings.wisdom_hourly_ping) return;

            const dialog = document.getElementById('adanDialog');
            ringPing(() => dialog.open && dialog.dataset.kind === 'hour');
        };

        // Preview without waiting for the next hour: ?wisdom=test
        if (addressParameter('wisdom') === 'test') announceHour(lastHour);

        setInterval(() => {
            const now = Date.now();
            const hour = startOfHour(now);
            if (hour === lastHour) return;

            lastHour = hour;
            // Skip an hour that started while the device was asleep.
            if (now - hour <= HOUR_START_GRACE_MS) announceHour(hour);
        }, 1000);
    }

    // ---- Ping ----
    // A short bell made in the browser, so there is no audio file to load.
    const PING_FREQUENCY = 880; // Hz, the note of the bell
    const PING_VOLUME = 0.3; // 0 to 1
    const PING_PARTIALS = [[1, 1, 1.4], [2.76, 0.35, 0.6], [5.4, 0.12, 0.25]]; // [frequency ratio, level, seconds to fade]

    const ping = {
        context: null,
        wanted: null // says whether the ping that waits for sound to be allowed is still worth playing
    };

    // Rings once. Where the browser refuses to play sound before the visitor's first click, the ping rings
    // at that click, as long as `stillWanted()` holds.
    function ringPing(stillWanted) {
        if (!ping.context) {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            if (!AudioContextClass) return;

            ping.context = new AudioContextClass();
            ping.context.addEventListener('statechange', tryPing);
            for (const type of ['click', 'keydown']) {
                window.addEventListener(type, tryPing, { capture: true, passive: true });
            }
        }

        ping.wanted = stillWanted;
        tryPing();
    }

    function tryPing() {
        const context = ping.context;
        if (!ping.wanted) return;

        if (context.state !== 'running') {
            // Granted at once after a click on the page; `statechange` then comes back here.
            context.resume().catch(() => {});
            return;
        }

        const stillWanted = ping.wanted;
        ping.wanted = null;
        if (stillWanted()) playPing(context);
    }

    function playPing(context) {
        const now = context.currentTime;
        const output = context.createGain();
        output.gain.value = PING_VOLUME;
        output.connect(context.destination);

        PING_PARTIALS.forEach(([ratio, level, fade], index) => {
            const oscillator = context.createOscillator();
            const envelope = context.createGain();
            oscillator.frequency.value = PING_FREQUENCY * ratio;
            envelope.gain.setValueAtTime(0.0001, now);
            envelope.gain.exponentialRampToValueAtTime(level, now + 0.008);
            envelope.gain.exponentialRampToValueAtTime(0.0001, now + fade);
            oscillator.connect(envelope);
            envelope.connect(output);
            oscillator.start(now);
            oscillator.stop(now + fade + 0.05);
            if (index === 0) oscillator.onended = () => output.disconnect(); // the longest one
        });
    }

    // ---- Frame fuse ----
    // The khzana frame burns like the fuse of a bomb. It is whole when a prayer time enters, burns the way the
    // braid runs (down the left side, along the bottom, up the right side and back along the top) and is used
    // up when the next prayer time enters. So its speed follows the wait: the four sides burn in an hour and a
    // half between Maghrib and Isha, and take the whole night between Isha and Sobh.
    // Hovering the burning point shows the time left, counting down.

    const FUSE_TEST_LAP_MS = 60 * 1000; // ?fuse=test burns the whole frame in a minute, again and again
    const FUSE_STEP_PX = 0.5; // the burning point is drawn again each time it has moved this far
    const FUSE_TRAIL_PX = 70; // how far behind the burning point the fuse still glows
    const FUSE_SPARKS = 6;
    const FUSE_TIP_GAP_PX = 14;
    const FUSE_RETRY_MS = 5000; // how often to look again while no prayer time is known
    const FUSE_BOOM_GRACE_MS = 3000; // how long after a prayer time the fuse may still go off

    const fuse = {
        frame: null, // the braid still to burn
        ash: null, // the burnt braid
        ember: null, // the glow just behind the burning point
        spark: null, // the burning point
        tip: null,
        tipLabel: null,
        tipName: null,
        tipCount: null,
        tipAt: null,
        tipReasons: new Set(), // why the bubble is open: 'hover', 'focus', 'pinned'
        tipIntervalId: null,
        path: null,
        point: { x: 0, y: 0, nx: 1, ny: 0 },
        span: null, // { location, start, end, prayer }: what the fuse is burning towards
        testStart: 0,
        timerId: null
    };

    // The middle line of the braid: a rectangle with rounded corners, followed the way the braid runs from the
    // end of the top side. `pointAt(distance)` gives the place that far along it, with the direction that points
    // into the page from there; `angleAt(distance)` gives where it is seen from the centre of the page, in
    // degrees clockwise from the top, as CSS conic gradients count them.
    function fusePath(frame) {
        const box = frame.getBoundingClientRect();
        const size = parseFloat(getComputedStyle(frame).borderTopWidth) || 5;
        const radius = size * 2.5; // the corners of the border image are three times as wide as the braid
        const left = box.left + size / 2;
        const top = box.top + size / 2;
        const right = box.right - size / 2;
        const bottom = box.bottom - size / 2;
        const quarter = Math.PI / 2;

        const corner = (x, y, from) => ({
            length: radius * quarter,
            at: (share) => {
                const angle = from - share * quarter;
                return { x: x + radius * Math.cos(angle), y: y + radius * Math.sin(angle), nx: -Math.cos(angle), ny: -Math.sin(angle) };
            }
        });
        const side = (x0, y0, x1, y1, nx, ny) => ({
            length: Math.hypot(x1 - x0, y1 - y0),
            at: (share) => ({ x: x0 + (x1 - x0) * share, y: y0 + (y1 - y0) * share, nx, ny })
        });
        const pieces = [
            corner(left + radius, top + radius, -quarter),
            side(left, top + radius, left, bottom - radius, 1, 0),
            corner(left + radius, bottom - radius, Math.PI),
            side(left + radius, bottom, right - radius, bottom, 0, -1),
            corner(right - radius, bottom - radius, quarter),
            side(right, bottom - radius, right, top + radius, -1, 0),
            corner(right - radius, top + radius, 0),
            side(right - radius, top, left + radius, top, 0, 1)
        ];
        const length = pieces.reduce((total, piece) => total + piece.length, 0);

        function pointAt(distance) {
            let rest = Math.min(Math.max(distance, 0), length);
            for (const piece of pieces) {
                if (rest <= piece.length) return piece.at(piece.length ? rest / piece.length : 0);
                rest -= piece.length;
            }
            return pieces[pieces.length - 1].at(1);
        }

        function angleAt(distance) {
            const point = pointAt(distance);
            const degrees = Math.atan2(point.x - (box.left + box.width / 2), (box.top + box.height / 2) - point.y) * 180 / Math.PI;
            return (degrees + 360) % 360;
        }

        return { length, pointAt, angleAt };
    }

    // The wait the fuse is burning through: from the prayer that entered last to the next one.
    // With ?fuse=test it is a lap of a minute, named after the next prayer.
    function fuseSpan(now) {
        const location = adanController.location;
        const current = fuse.span;
        if (current && current.location === location && now >= current.start && now < current.end) return current;

        const schedule = location ? buildPrayerSchedule(new Date(now)) : [];
        const previous = schedule.filter(entry => entry.time <= now).pop();
        const next = schedule.find(entry => entry.time > now);

        if (fuse.testStart) {
            const start = now - (now - fuse.testStart) % FUSE_TEST_LAP_MS;
            fuse.span = { location, start, end: start + FUSE_TEST_LAP_MS, prayer: next ? next.prayer : 'dhuhr' };
        } else {
            // No location, or no prayer on either side (polar day or night): no fuse.
            fuse.span = previous && next ? { location, start: previous.time, end: next.time, prayer: next.prayer } : null;
        }
        return fuse.span;
    }

    // Draws the fuse as it is at `now`, and returns in how many milliseconds it needs drawing again.
    function drawFuse(now) {
        const { frame, ash, ember, spark } = fuse;
        const span = fuseSpan(now);

        frame.classList.toggle('is-fuse', Boolean(span));
        ash.hidden = ember.hidden = spark.hidden = !span;
        if (!span) {
            showFuseTip();
            return FUSE_RETRY_MS;
        }

        if (!fuse.path) fuse.path = fusePath(frame);
        const path = fuse.path;
        const progress = Math.min(Math.max((now - span.start) / (span.end - span.start), 0), 1);
        const distance = progress * path.length;
        const turn = (degrees) => ((degrees % 360) + 360) % 360;

        // The burnt part is what is seen from the centre of the page between the burning point and the start
        // of the fuse, going clockwise.
        const from = path.angleAt(distance);
        let burnt = turn(path.angleAt(0) - from);
        if (progress > 0.5 && burnt < 180) burnt = 360;
        if (progress < 0.5 && burnt > 180) burnt = 0;
        const trail = Math.min(turn(path.angleAt(Math.max(distance - FUSE_TRAIL_PX, 0)) - from), burnt);

        for (const layer of [frame, ash, ember]) {
            layer.style.setProperty('--fuse-from', `${from.toFixed(3)}deg`);
            layer.style.setProperty('--fuse-burnt', `${burnt.toFixed(3)}deg`);
            layer.style.setProperty('--fuse-trail', `${trail.toFixed(3)}deg`);
        }

        fuse.point = path.pointAt(distance);
        spark.style.transform = `translate(${fuse.point.x.toFixed(2)}px, ${fuse.point.y.toFixed(2)}px)`;
        if (!fuse.tip.hidden) placeFuseTip();

        const msPerStep = FUSE_STEP_PX * (span.end - span.start) / path.length;
        return Math.min(Math.max(msPerStep, 16), 1000);
    }

    function tickFuse() {
        clearTimeout(fuse.timerId);
        const now = Date.now();
        const previous = fuse.span;
        fuse.timerId = setTimeout(tickFuse, drawFuse(now));

        // The fuse is used up: the prayer time enters, and a new fuse is lit for the next one.
        if (previous && fuse.span && fuse.span !== previous && now >= previous.end && now - previous.end < FUSE_BOOM_GRACE_MS) {
            fuse.spark.classList.remove('is-boom');
            void fuse.spark.offsetWidth; // so that the animation starts again
            fuse.spark.classList.add('is-boom');
        }
        if (fuse.span !== previous) updateFuseTip();
    }

    // Sends a spark off in a new direction, more or less towards the inside of the page.
    function throwFuseSpark(particle) {
        const angle = Math.atan2(fuse.point.ny, fuse.point.nx) + (Math.random() - 0.5) * Math.PI * 1.3;
        const reach = 8 + Math.random() * 20;
        particle.style.setProperty('--dx', `${(Math.cos(angle) * reach).toFixed(1)}px`);
        particle.style.setProperty('--dy', `${(Math.sin(angle) * reach).toFixed(1)}px`);
    }

    // "Next prayer / Asr · العصر / 01:23:45 / at 3:42 PM · Casablanca"
    function updateFuseTip() {
        const span = fuse.span;
        if (!span) return;

        const [prayerName, prayerNameArabic] = PRAYER_NAMES[span.prayer];
        const arabicName = document.createElement('bdi');
        arabicName.lang = 'ar';
        arabicName.textContent = prayerNameArabic;
        fuse.tipName.replaceChildren(`${prayerName} · `, arabicName);
        fuse.tipLabel.textContent = fuse.testStart ? 'Next prayer (preview)' : 'Next prayer';

        const secondsLeft = Math.max(Math.ceil((span.end - Date.now()) / 1000), 0);
        const twoDigits = (value) => String(value).padStart(2, '0');
        const count = `${twoDigits(Math.floor(secondsLeft / 3600))}:${twoDigits(Math.floor(secondsLeft / 60) % 60)}:${twoDigits(secondsLeft % 60)}`;
        if (fuse.tipCount.textContent !== count) fuse.tipCount.textContent = count;

        const city = span.location && span.location.city;
        fuse.tipAt.textContent = fuse.testStart ? 'the frame burns in a minute' : `at ${formatClockTime(span.end)}${city ? ` · ${city}` : ''}`;
    }

    // The bubble sits next to the burning point, on the side of the page, and stays inside the frame.
    function placeFuseTip() {
        const { tip, point } = fuse;
        const width = tip.offsetWidth;
        const height = tip.offsetHeight;
        const away = FUSE_TIP_GAP_PX + (Math.abs(point.nx) * width + Math.abs(point.ny) * height) / 2;
        const margin = 10;
        const keepIn = (value, size, room) => Math.min(Math.max(value, margin), Math.max(room - size - margin, margin));
        const x = keepIn(point.x + point.nx * away - width / 2, width, document.documentElement.clientWidth);
        const y = keepIn(point.y + point.ny * away - height / 2, height, document.documentElement.clientHeight);
        tip.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    }

    // Opens the bubble for as long as there is a reason to (the pointer is on the burning point, it has the
    // keyboard focus, or it was tapped), and counts down in it meanwhile.
    function showFuseTip(reason, on) {
        if (reason) fuse.tipReasons[on ? 'add' : 'delete'](reason);
        const open = Boolean(fuse.span) && fuse.tipReasons.size > 0;
        if (open === !fuse.tip.hidden) return;

        fuse.tip.hidden = !open;
        clearInterval(fuse.tipIntervalId);
        if (open) {
            updateFuseTip();
            placeFuseTip();
            fuse.tipIntervalId = setInterval(updateFuseTip, 250);
        }
    }

    async function initFrameFuse(settings) {
        const frame = document.querySelector('.khzana-frame');
        if (!settings.frame_fuse || !frame || !window.PrayerTimes) return;

        await preparePrayerTimes(settings);
        if (addressParameter('fuse') === 'test') fuse.testStart = Date.now();

        const add = (tag, className, parent) => {
            const element = document.createElement(tag);
            element.className = className;
            if (parent) parent.append(element);
            return element;
        };

        fuse.ash = add('div', 'khzana-fuse-ash');
        fuse.ember = add('div', 'khzana-fuse-ember');
        fuse.ash.setAttribute('aria-hidden', 'true');
        fuse.ember.setAttribute('aria-hidden', 'true');

        fuse.tip = add('div', 'khzana-fuse-tip');
        fuse.tip.id = 'khzanaFuseTip';
        fuse.tip.setAttribute('role', 'tooltip');
        fuse.tip.hidden = true;
        fuse.tipLabel = add('span', 'khzana-fuse-tip-label', fuse.tip);
        fuse.tipName = add('strong', 'khzana-fuse-tip-name', fuse.tip);
        fuse.tipCount = add('span', 'khzana-fuse-tip-count', fuse.tip);
        fuse.tipAt = add('span', 'khzana-fuse-tip-at', fuse.tip);

        const spark = fuse.spark = add('button', 'khzana-fuse-spark');
        spark.type = 'button';
        spark.setAttribute('aria-label', 'Time left until the next prayer');
        spark.setAttribute('aria-describedby', fuse.tip.id);
        for (let i = 0; i < FUSE_SPARKS; i++) {
            const particle = add('i', 'khzana-fuse-particle', spark);
            particle.style.animationDuration = `${(0.45 + Math.random() * 0.6).toFixed(2)}s`;
            particle.style.animationDelay = `${(-Math.random()).toFixed(2)}s`;
            throwFuseSpark(particle);
            particle.addEventListener('animationiteration', () => throwFuseSpark(particle));
        }

        spark.addEventListener('pointerenter', () => showFuseTip('hover', true));
        spark.addEventListener('pointerleave', () => showFuseTip('hover', false));
        spark.addEventListener('focus', () => showFuseTip('focus', true));
        spark.addEventListener('blur', () => showFuseTip('focus', false));
        // A finger cannot hover: a tap keeps the bubble open until the next tap elsewhere.
        spark.addEventListener('pointerdown', (event) => {
            if (event.pointerType !== 'mouse') showFuseTip('pinned', true);
        });
        document.addEventListener('pointerdown', (event) => {
            if (!spark.contains(event.target)) showFuseTip('pinned', false);
        });
        spark.addEventListener('keydown', (event) => {
            if (event.key !== 'Escape') return;
            fuse.tipReasons.clear();
            showFuseTip();
        });
        spark.addEventListener('animationend', (event) => {
            if (event.animationName === 'khzana-fuse-boom') spark.classList.remove('is-boom');
        });

        fuse.frame = frame;
        frame.after(fuse.ash, fuse.ember, spark, fuse.tip);

        // The frame changes size with the window, and also when the window gets or loses its scrollbar (a long
        // page is opened): the frame stops at the scrollbar. No resize event is sent for that, so the frame
        // itself is watched; otherwise the burning point would stay where the frame used to be, under the
        // scrollbar.
        const layOutAgain = () => {
            fuse.path = null;
            tickFuse();
        };
        if (window.ResizeObserver) new ResizeObserver(layOutAgain).observe(frame);
        else window.addEventListener('resize', layOutAgain);
        document.addEventListener('visibilitychange', () => {
            if (!document.hidden) tickFuse(); // catch up after a while in a background tab
        });
        tickFuse();
    }

    function initCelebrations(settings) {
        let mouseX = window.innerWidth / 2;
        let mouseY = window.innerHeight / 2;

        window.addEventListener('mousemove', (event) => {
            mouseX = event.clientX;
            mouseY = event.clientY;
        });

        const intervalSeconds = Number(settings.animation_automation_time_interval) || 3;
        const intervalMs = Math.max(intervalSeconds, 0.5) * 1000;

        function burstAt(x, y) {
            if (typeof confetti === 'function') {
                confetti({ position: { x, y } });
            }
        }

        setInterval(() => {
            burstAt(mouseX, mouseY);
        }, intervalMs);

        if (settings.celebration_when_click) {
            window.addEventListener('click', (event) => {
                burstAt(event.clientX, event.clientY);
            });
        }
    }

    async function initModeEffects() {
        let settings = { ...DEFAULT_SETTINGS };

        try {
            const settingPaths = ['setting.yaml', './setting.yaml', '/setting.yaml', '../setting.yaml'];

            for (const path of settingPaths) {
                const response = await fetch(path);
                if (!response.ok) {
                    continue;
                }

                settings = parseSettingYaml(await response.text());
                break;
            }
        } catch (error) {
            console.warn('Could not load setting.yaml; using defaults.', error);
        }

        if (!VALID_MODES.has(settings.mode)) {
            console.warn(`Unknown mode "${settings.mode}"; falling back to normal.`);
            settings.mode = 'normal';
        }

        const catalog = await loadAudiosCatalog();
        const validGenres = new Set([...catalog.map(track => track.genre), 'no', 'random']);

        if (!validGenres.has(settings.genre)) {
            console.warn(`Unknown genre "${settings.genre}"; falling back to no audio.`);
            settings.genre = 'no';
        }

        // The adan is set up first: when the page opens in a prayer time, the music waits for it.
        // A slow location lookup does not hold the music back for long.
        const adanSetUp = initAdan(settings, catalog).catch(error => console.warn('Could not set up the adan.', error));
        await Promise.race([adanSetUp, wait(ADAN_PRIORITY_WAIT_MS)]);
        initHourlyWisdom(settings).catch(error => console.warn('Could not set up the wisdom of the hour.', error));
        initFrameFuse(settings).catch(error => console.warn('Could not set up the frame fuse.', error));
        await configurePlayer(resolveAudioSelection(settings, catalog));

        if (settings.mode === 'celebrations') {
            try {
                await loadScript('https://cdn.jsdelivr.net/npm/@hiseb/confetti@2.1.0/dist/confetti.min.js');
                initCelebrations(settings);
            } catch (error) {
                console.error('Failed to load confetti library.', error);
            }
        }

        // 7idad mode: reserved for future effects
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initModeEffects);
    } else {
        initModeEffects();
    }
})();
