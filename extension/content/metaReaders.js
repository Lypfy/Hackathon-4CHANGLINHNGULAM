(() => {
  const article = '[role="article"], article, [data-pagelet^="FeedUnit_"]';
  const row = '[role="row"]';
  const story = '[data-ad-preview="message"], [data-ad-comet-preview="message"], [data-ad-rendering-role="story_message"]';
  const structuralOwner = article + ', ' + row;
  // Search cards can expose the story text without an enclosing feed article.
  const owner = structuralOwner + ', ' + story;
  const ownerOf = el => el.closest(structuralOwner) || el.closest(story);
  const blocked = '[data-famalert-ui], [contenteditable="true"], [role="textbox"], [aria-hidden="true"], [hidden], script, style';
  const attachments = 'a[href*="/photo/"] img, a[href*="/photo.php"] img, a[href*="/photos/"] img, [data-testid="message_attachment"] img';
  const chatPhoto = '[role="button"][aria-label="Mở ảnh"], [role="button"][aria-label="Open photo"], [role="button"][aria-label="Open image"], button[aria-label="Mở ảnh"], button[aria-label="Open photo"], button[aria-label="Open image"]';
  const owned = (root, selector) => [...root.querySelectorAll(selector)].filter(el =>
    ownerOf(el) === root && !el.closest(blocked) && el.getClientRects().length);
  function facebook(root) {
    if (root.closest('[role="log"]')) return null;
    const label = root.getAttribute('aria-label') || '';
    const comment = /^(comment|reply|bình luận|phản hồi)(?:\s|$)/i.test(label);
    let bodies = root.matches(story) ? [root] : owned(root, story);
    if (comment) bodies = owned(root, '[dir="auto"]').filter(el => !el.closest('a,[role="button"],button'));
    if (!comment && root.parentElement?.closest(article) && !bodies.length) return null;
    if (!comment && !bodies.length && !root.closest('[role="feed"]')) return null;
    return {kind: comment ? 'comment' : 'post', scope: root, bodies};
  }
  function incomingScope(root) {
    const scope = root.closest('[role="grid"],[role="log"]');
    if (!scope || root.closest(blocked) || ownerOf(root) !== root) return null;
    const name = scope.getAttribute('aria-label') || '';
    if (!/messages|tin nhắn|conversation|cuộc trò chuyện/i.test(name)) return null;
    const accessibilityLabel = [...root.querySelectorAll('[aria-label]')]
      .map(el => el.getAttribute('aria-label'))
      .find(label => /tin nhắn do .+gửi lúc|message (?:sent )?by /i.test(label)) || '';
    const label = root.getAttribute('aria-label') || accessibilityLabel;
    const direction = root.getAttribute('data-message-direction');
    if (/(?:^|[\s,])(?:you sent|bạn đã gửi|bạn gửi|bạn:|you:)|tin nhắn do\s+bạn\s*gửi|message (?:sent )?by you/i.test(label) || direction === 'outgoing') return null;
    if (direction !== 'incoming' && !/^.{1,100}?\s(?:sent|đã gửi)\s*:|tin nhắn do\s+.+?\s*gửi lúc|message (?:sent )?by /i.test(label)) return null;
    return scope;
  }
  function messenger(root) {
    const scope = incomingScope(root);
    if (!scope) return null;
    return {kind:'message', scope, bodies:owned(root,'[dir="auto"]').filter(el => !el.closest('button,[role="button"]'))};
  }
  function readItem(root) {
    if (!root?.matches(owner) || ownerOf(root) !== root || root.closest(blocked)) return null;
    const inChat = root.closest('[role="grid"],[role="log"]');
    const item = inChat ? messenger(root) || (owned(root, story).length === 1 ? facebook(root) : null) : facebook(root);
    if (!item) return null;
    const text = [];
    const links = new Set();
    for (const body of item.bodies.filter(el => !item.bodies.some(other => other !== el && other.contains(el)))) {
      const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const parent = node.parentElement;
        if (ownerOf(parent) !== root || parent.closest(blocked+',button,[role="button"]')) continue;
        if (!parent.getClientRects().length || getComputedStyle(parent).visibility !== 'visible') continue;
        text.push(node.textContent);
        const link = parent.closest('a[href]');
        if (link && /^https?:$/.test(link.protocol)) links.add(link.href);
      }
    }
    const imageSelector = item.kind === 'message'
      ? attachments + ', ' + chatPhoto.split(', ').map(selector => selector + ' img').join(', ') +
        ', img[alt="Mở ảnh"], img[alt="Open photo"], img[alt="Open image"]'
      : attachments;
    const images = owned(root, imageSelector).filter(img => {
      if (getComputedStyle(img).visibility !== 'visible') return false;
      if (img.closest('header, h2, h3, [role="heading"], [data-visualcompletion="ignore-dynamic"]')) return false;
      if (/avatar|profile picture|ảnh đại diện|emoji|sticker/i.test(img.alt)) return false;
      return img.matches('[data-visualcompletion="media-vc-image"]') ||
        (item.kind === 'message' && Boolean(img.closest(chatPhoto))) ||
        (item.kind === 'message' && /^(Mở ảnh|Open photo|Open image)$/.test(img.alt) && Boolean(img.closest('[role="button"],button'))) ||
        Boolean(img.closest('[data-testid="message_attachment"]')) ||
        item.bodies.some(body => body.contains(img));
    });
    const scopeKey = location.pathname + '|' + (item.scope.getAttribute('aria-label') || '');
    const itemKey = root.getAttribute('data-message-id') || root.getAttribute('data-ft') || root.getAttribute('aria-label') || '';
    return {root, scope:item.scope, scopeKey, itemKey, kind:item.kind, text:[...links,text.join(' ').trim()].filter(Boolean).join('\n'), images,
      textTargets: item.bodies.filter(body => !body.closest('h1,h2,h3,[role="heading"]') && body.textContent.trim())};
  }
  globalThis.metaReaders = {owner,readItem,incomingScope};
})();
