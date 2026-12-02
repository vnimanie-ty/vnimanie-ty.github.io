/* Типограф: не даёт коротким словам висеть в конце строки и тире — начинать строку.
   Ставит неразрывный пробел после предлогов, союзов и частиц, перед тире и после чисел. */
(function () {
  const NBSP = ' ';
  const SHORT = 'а|в|во|и|к|ко|о|об|обо|с|со|у|я|на|не|ни|по|за|из|от|до|для|при|без|под|над|про|что|как|но|да|ну|же|ли|бы|или|ты|мы|вы|он|она|оно|они|её|его|их|это|то|та|те|все|всё|уже|ещё|если|чем|где|так|раз|вас|нас|тебя|себя|свои|твой|твоя|твоё|твои|мой|моя|моё|мои';
  const reShort = new RegExp('(^|[\\s\\u00A0(«])(' + SHORT + ')\\s+', 'gi');
  const reDash = /\s+(—|–)/g;
  const reNum = /(\d)\s+(?=[А-Яа-яЁё%])/g;
  const reHyph = /([А-Яа-яЁё])-(то|либо|нибудь|ка|таки|за)(?![А-Яа-яЁё])/g; // «кем-то» не разрывается по дефису
  const SKIP = 'script,style,textarea,input,select,option,code,pre';

  function fix(text) {
    let t = text, prev;
    do { prev = t; t = t.replace(reShort, (m, a, w) => a + w + NBSP); } while (t !== prev); // «и в», «а с» подряд
    return t.replace(reDash, NBSP + '$1').replace(reNum, '$1' + NBSP).replace(reHyph, '$1\u2011$2');
  }

  window.typograph = function (root) {
    const walker = document.createTreeWalker(root || document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: n => (n.parentElement && n.parentElement.closest(SKIP)) ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT,
    });
    const nodes = []; while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(n => { const v = fix(n.nodeValue); if (v !== n.nodeValue) n.nodeValue = v; });
  };
})();
