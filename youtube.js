(() => {
  "use strict";

  const config = window.FOCUS_CONFIG || {};
  const PLAYLIST_ID = config.youtubePlaylistId || "OLAK5uy_kDK0_E3Jat8XJA6C4fKRfQQkfxnACLGgY";

  const els = {
    deck: document.getElementById("minimalPlayer"),
    state: document.getElementById("youtubeState"),
    trackName: document.getElementById("trackName"),
    remaining: document.getElementById("trackRemaining"),
    playPause: document.getElementById("musicPlayPause"),
    playIcon: document.getElementById("musicPlayIcon"),
    previous: document.getElementById("previousTrack"),
    next: document.getElementById("nextTrack"),
    help: document.getElementById("youtubeHelp"),
  };

  const state = {
    player: null,
    ready: false,
    playlistCued: false,
    hasStarted: false,
    isPlaying: false,
    metadataTimer: null,
    titleRequestId: 0,
    consecutiveTrackErrors: 0,
    lastErrorCode: null,
  };

  function formatSeconds(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) return "--:--";
    const rounded = Math.max(0, Math.ceil(seconds));
    const minutes = Math.floor(rounded / 60);
    const secs = rounded % 60;
    return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }

  function setControlsEnabled(enabled) {
    els.playPause.disabled = !enabled;
    els.previous.disabled = !enabled;
    els.next.disabled = !enabled;
  }

  function renderPlayingState() {
    els.deck.classList.toggle("music-playing", state.isPlaying);
    els.playIcon.textContent = state.isPlaying ? "Ⅱ" : "▶";
    els.playPause.setAttribute("aria-label", state.isPlaying ? "Pause music" : "Play music");
  }

  function currentVideoId() {
    if (!state.player) return "";
    try {
      const url = state.player.getVideoUrl?.() || "";
      return new URL(url).searchParams.get("v") || "";
    } catch (_) {
      const playlist = state.player.getPlaylist?.() || [];
      const index = Number(state.player.getPlaylistIndex?.());
      return Number.isInteger(index) && playlist[index] ? playlist[index] : "";
    }
  }

  async function updateTitle() {
    if (!state.player) return;
    const requestId = ++state.titleRequestId;

    // This method is available in the web player in current browsers. We keep a
    // no-key fallback below so the site still works if YouTube changes it.
    try {
      if (typeof state.player.getVideoData === "function") {
        const data = state.player.getVideoData();
        if (data?.title) {
          els.trackName.textContent = data.title;
          return;
        }
      }
    } catch (_) {
      // Continue to fallback.
    }

    const videoId = currentVideoId();
    if (!videoId) return;

    try {
      const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${videoId}`)}&format=json`;
      const response = await fetch(endpoint);
      if (!response.ok) throw new Error(`oEmbed ${response.status}`);
      const data = await response.json();
      if (requestId === state.titleRequestId && data?.title) {
        els.trackName.textContent = data.title;
      }
    } catch (_) {
      if (requestId === state.titleRequestId) {
        els.trackName.textContent = "Current playlist track";
      }
    }
  }

  function updateRemaining() {
    if (!state.player || !state.ready) {
      els.remaining.textContent = "--:-- LEFT";
      return;
    }

    try {
      const duration = Number(state.player.getDuration?.()) || 0;
      const current = Number(state.player.getCurrentTime?.()) || 0;
      if (duration > 0) {
        els.remaining.textContent = `${formatSeconds(Math.max(0, duration - current))} LEFT`;
      } else {
        els.remaining.textContent = "--:-- LEFT";
      }
    } catch (_) {
      els.remaining.textContent = "--:-- LEFT";
    }
  }

  function startMetadataTimer() {
    window.clearInterval(state.metadataTimer);
    state.metadataTimer = window.setInterval(updateRemaining, 500);
  }

  function shuffleAndLoop() {
    if (!state.player) return;
    try {
      state.player.setShuffle(true);
      state.player.setLoop(true);
    } catch (error) {
      console.warn("Could not set playlist behavior:", error);
    }
  }

  function chooseRandomFirstTrackAndPlay() {
    const playlist = state.player?.getPlaylist?.() || [];
    if (playlist.length > 1) {
      const index = Math.floor(Math.random() * playlist.length);
      state.player.playVideoAt(index);
    } else {
      state.player?.playVideo?.();
    }
    state.hasStarted = true;
  }

  function toggleMusic() {
    if (!state.player || !state.ready) return;
    try {
      const playerState = state.player.getPlayerState();
      if (!state.hasStarted || playerState === window.YT.PlayerState.CUED || playerState === window.YT.PlayerState.UNSTARTED) {
        shuffleAndLoop();
        chooseRandomFirstTrackAndPlay();
      } else if (playerState === window.YT.PlayerState.PLAYING) {
        state.player.pauseVideo();
      } else {
        state.player.playVideo();
      }
    } catch (error) {
      console.error(error);
      els.state.textContent = "PLAYBACK ERROR";
    }
  }

  function skip(direction) {
    if (!state.player || !state.ready) return;
    try {
      shuffleAndLoop();
      if (!state.hasStarted) {
        chooseRandomFirstTrackAndPlay();
        return;
      }
      if (direction === "next") state.player.nextVideo();
      else state.player.previousVideo();
    } catch (error) {
      console.error(error);
      els.state.textContent = "SKIP ERROR";
    }
  }

  function onReady(event) {
    state.ready = true;
    state.player = event.target;

    if (window.location.protocol === "file:") {
      els.state.textContent = "WEB SERVER REQUIRED";
      els.trackName.textContent = "Open this site through GitHub Pages or localhost";
      els.remaining.textContent = "--:-- LEFT";
      els.help.textContent = "YouTube playback cannot be reliably authorized from a file:// page. Publish to GitHub Pages, or preview with a local web server such as: python3 -m http.server 8000";
      setControlsEnabled(false);
      return;
    }

    els.state.textContent = "YOUTUBE READY";
    els.state.classList.add("ready");
    els.help.textContent = "Shuffle is automatic. There is no playlist list or seek control on this page.";

    // Cue rather than autoplay. Music begins only from the user's Play button.
    state.player.cuePlaylist({
      listType: "playlist",
      list: PLAYLIST_ID,
      index: 0,
      startSeconds: 0,
    });
    setControlsEnabled(true);
    startMetadataTimer();
  }

  function onStateChange(event) {
    if (!window.YT) return;
    const playerState = event.data;
    state.isPlaying = playerState === window.YT.PlayerState.PLAYING;
    renderPlayingState();

    if (playerState === window.YT.PlayerState.CUED) {
      state.playlistCued = true;
      shuffleAndLoop();
      els.trackName.textContent = "Press play to begin";
    }

    if (playerState === window.YT.PlayerState.PLAYING) {
      state.consecutiveTrackErrors = 0;
      state.lastErrorCode = null;
    }

    if (
      playerState === window.YT.PlayerState.PLAYING ||
      playerState === window.YT.PlayerState.PAUSED ||
      playerState === window.YT.PlayerState.BUFFERING
    ) {
      state.hasStarted = true;
      updateTitle();
      updateRemaining();
    }

    if (playerState === window.YT.PlayerState.ENDED) {
      // Loop is enabled, but this is a harmless extra guard.
      state.player.nextVideo();
    }
  }

  function onError(event) {
    const code = Number(event.data);
    state.lastErrorCode = code;
    console.error("YouTube player error:", code);

    if (code === 153) {
      els.state.textContent = "WEB ORIGIN REQUIRED";
      els.trackName.textContent = "YouTube blocked this local preview";
      els.remaining.textContent = "--:-- LEFT";
      els.help.textContent = "Open the site from GitHub Pages (https://...) or a localhost web server instead of double-clicking index.html.";
      setControlsEnabled(false);
      return;
    }

    if (code === 101 || code === 150 || code === 100 || code === 5) {
      state.consecutiveTrackErrors += 1;
      els.state.textContent = code === 101 || code === 150 ? "SKIPPING RESTRICTED TRACK" : "SKIPPING TRACK";
      els.trackName.textContent = code === 101 || code === 150
        ? "This track does not allow embedded playback"
        : "This track could not be played";
      els.remaining.textContent = "--:-- LEFT";

      // Skip a few unavailable items automatically, but stop if the playlist
      // appears broadly incompatible with embedded playback.
      if (state.consecutiveTrackErrors <= 8) {
        window.setTimeout(() => {
          try {
            state.player?.nextVideo?.();
          } catch (_) {}
        }, 500);
      } else {
        els.state.textContent = "PLAYLIST NOT EMBEDDABLE";
        els.trackName.textContent = "Too many tracks are blocked from embedded playback";
        els.help.textContent = "Use a normal YouTube playlist whose videos allow embedding, rather than a YouTube Music album/playlist with restricted tracks.";
        setControlsEnabled(false);
      }
      return;
    }

    els.state.textContent = `YOUTUBE ERROR ${code || ""}`.trim();
    els.trackName.textContent = "Playback could not be started";
    els.remaining.textContent = "--:-- LEFT";
    els.help.textContent = "Try reloading the page. If the error continues, the playlist may not support embedded playback.";
  }


  window.onYouTubeIframeAPIReady = function onYouTubeIframeAPIReady() {
    const webOrigin = /^https?:$/.test(window.location.protocol) ? window.location.origin : undefined;
    state.player = new window.YT.Player("youtubePlayer", {
      width: "200",
      height: "200",
      ...(webOrigin ? { host: "https://www.youtube.com" } : {}),
      playerVars: {
        ...(webOrigin ? { origin: webOrigin } : {}),
        controls: 0,
        disablekb: 1,
        fs: 0,
        playsinline: 1,
        rel: 0,
      },
      events: {
        onReady,
        onStateChange,
        onError,
        onAutoplayBlocked: () => {
          els.state.textContent = "PRESS PLAY";
          els.help.textContent = "Your browser blocked scripted playback. Press the Play button once to start music.";
        },
      },
    });
  };

  els.playPause.addEventListener("click", toggleMusic);
  els.previous.addEventListener("click", () => skip("previous"));
  els.next.addEventListener("click", () => skip("next"));

  // If the API script finished before this file was evaluated (rare but valid), initialize now.
  if (window.YT?.Player) {
    window.onYouTubeIframeAPIReady();
  }
})();
