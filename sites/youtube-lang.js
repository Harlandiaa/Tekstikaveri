// Runs in YouTube's own page context ("world": "MAIN") so it can ask the player which caption
// track is showing. It writes the language to <html data-tk-caption-lang="fi">, which the
// extension's content script (in its isolated world) reads. Nothing else is touched.
(function () {
  function update() {
    const player = document.getElementById('movie_player') || document.querySelector('.html5-video-player');
    let lang = '';
    try {
      const track = player && player.getOption && player.getOption('captions', 'track');
      if (track) lang = (track.translationLanguage && track.translationLanguage.languageCode) || track.languageCode || '';
    } catch (e) { /* player not ready yet */ }
    if (document.documentElement.dataset.tkCaptionLang !== lang) document.documentElement.dataset.tkCaptionLang = lang;
  }
  update();
  setInterval(update, 1000);
})();
