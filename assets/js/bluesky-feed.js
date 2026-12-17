/* Shows the latest posts from a Bluesky account using Bluesky's free public API.
   Runs in the visitor's browser, so new posts appear without rebuilding the site.

   Any element with data-bsky-feed becomes a feed. Options (as data- attributes):
     data-handle  Bluesky handle, e.g. phoenixvalleycon.com
     data-limit   how many posts to show (default 20)
     data-more    "false" to hide the "See more on Bluesky" button */
document.querySelectorAll('[data-bsky-feed]').forEach(function (root) {
  var handle = root.dataset.handle;
  var limit = Math.min(parseInt(root.dataset.limit, 10) || 20, 100);
  var showMore = root.dataset.more !== 'false';
  var profileURL = 'https://bsky.app/profile/' + encodeURIComponent(handle);
  // Ask for a few extra so we still have enough after skipping replies to others
  var api = 'https://public.api.bsky.app/xrpc/app.bsky.feed.getAuthorFeed' +
    '?actor=' + encodeURIComponent(handle) +
    '&limit=' + Math.min(limit + 10, 100) +
    '&filter=posts_and_author_threads';

  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function postURL(post) {
    var rkey = post.uri.split('/').pop();
    return 'https://bsky.app/profile/' + post.author.handle + '/post/' + rkey;
  }

  function timeAgo(iso) {
    var d = new Date(iso);
    var s = (Date.now() - d.getTime()) / 1000;
    if (s < 60) return 'just now';
    if (s < 3600) return Math.floor(s / 60) + 'm';
    if (s < 86400) return Math.floor(s / 3600) + 'h';
    if (s < 604800) return Math.floor(s / 86400) + 'd';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
  }

  /* Post text with links, mentions and hashtags made clickable (uses Bluesky "facets"). */
  function richText(record) {
    var frag = document.createDocumentFragment();
    var text = record.text || '';
    var facets = (record.facets || []).slice().sort(function (a, b) {
      return a.index.byteStart - b.index.byteStart;
    });
    var bytes = new TextEncoder().encode(text);
    var dec = new TextDecoder();
    var pos = 0;

    facets.forEach(function (f) {
      var start = f.index.byteStart, end = f.index.byteEnd;
      if (start < pos || end > bytes.length) return;
      if (start > pos) frag.appendChild(document.createTextNode(dec.decode(bytes.slice(pos, start))));
      var label = dec.decode(bytes.slice(start, end));
      var feat = (f.features || [])[0] || {};
      var href = null;
      if (feat.$type === 'app.bsky.richtext.facet#link') href = feat.uri;
      else if (feat.$type === 'app.bsky.richtext.facet#mention') href = 'https://bsky.app/profile/' + feat.did;
      else if (feat.$type === 'app.bsky.richtext.facet#tag') href = 'https://bsky.app/hashtag/' + encodeURIComponent(feat.tag);
      if (href && /^https?:\/\//.test(href)) {
        var a = el('a', null, label);
        a.href = href;
        a.target = '_blank';
        a.rel = 'noopener';
        frag.appendChild(a);
      } else {
        frag.appendChild(document.createTextNode(label));
      }
      pos = end;
    });
    if (pos < bytes.length) frag.appendChild(document.createTextNode(dec.decode(bytes.slice(pos))));
    return frag;
  }

  function renderMedia(embed, link) {
    if (!embed) return null;
    var type = embed.$type || '';

    if (type === 'app.bsky.embed.recordWithMedia#view') return renderMedia(embed.media, link);

    if (type === 'app.bsky.embed.images#view' && embed.images && embed.images.length) {
      var grid = el('div', 'pvc-bsky-images pvc-bsky-images-' + Math.min(embed.images.length, 4));
      embed.images.slice(0, 4).forEach(function (img) {
        var a = el('a');
        a.href = img.fullsize;
        a.target = '_blank';
        a.rel = 'noopener';
        var i = el('img');
        i.src = img.thumb;
        i.alt = img.alt || '';
        i.loading = 'lazy';
        if (img.aspectRatio && embed.images.length === 1) {
          i.style.aspectRatio = img.aspectRatio.width + ' / ' + img.aspectRatio.height;
        }
        a.appendChild(i);
        grid.appendChild(a);
      });
      return grid;
    }

    if (type === 'app.bsky.embed.video#view') {
      var v = el('a', 'pvc-bsky-video');
      v.href = link;
      v.target = '_blank';
      v.rel = 'noopener';
      v.setAttribute('aria-label', 'Watch video on Bluesky');
      if (embed.thumbnail) {
        var t = el('img');
        t.src = embed.thumbnail;
        t.alt = embed.alt || 'Video';
        t.loading = 'lazy';
        if (embed.aspectRatio) t.style.aspectRatio = embed.aspectRatio.width + ' / ' + embed.aspectRatio.height;
        v.appendChild(t);
      }
      v.appendChild(el('span', 'pvc-bsky-play', '▶'));
      return v;
    }

    if (type === 'app.bsky.embed.external#view' && embed.external) {
      var ex = embed.external;
      var card = el('a', 'pvc-bsky-card');
      card.href = ex.uri;
      card.target = '_blank';
      card.rel = 'noopener';
      if (ex.thumb) {
        var ci = el('img');
        ci.src = ex.thumb;
        ci.alt = '';
        ci.loading = 'lazy';
        card.appendChild(ci);
      }
      var body = el('span', 'pvc-bsky-card-body');
      body.appendChild(el('strong', null, ex.title || ex.uri));
      if (ex.description) body.appendChild(el('span', null, ex.description));
      try { body.appendChild(el('small', null, new URL(ex.uri).hostname)); } catch (e) {}
      card.appendChild(body);
      return card;
    }

    if (type === 'app.bsky.embed.record#view' && embed.record && embed.record.value) {
      var q = embed.record;
      var quote = el('a', 'pvc-bsky-quote');
      quote.href = postURL(q);
      quote.target = '_blank';
      quote.rel = 'noopener';
      quote.appendChild(el('strong', null, (q.author.displayName || q.author.handle)));
      quote.appendChild(el('span', null, q.value.text || ''));
      return quote;
    }
    return null;
  }

  function renderItem(item) {
    var post = item.post;
    var link = postURL(post);
    var art = el('article', 'pvc-bsky-post');

    if (item.reason && item.reason.$type === 'app.bsky.feed.defs#reasonRepost') {
      art.appendChild(el('p', 'pvc-bsky-repost', '🔁 Reposted'));
    }

    var head = el('header', 'pvc-bsky-head');
    if (post.author.avatar) {
      var av = el('img', 'pvc-bsky-avatar');
      av.src = post.author.avatar;
      av.alt = '';
      av.loading = 'lazy';
      head.appendChild(av);
    }
    var who = el('div', 'pvc-bsky-who');
    who.appendChild(el('strong', null, post.author.displayName || post.author.handle));
    who.appendChild(el('span', null, '@' + post.author.handle));
    head.appendChild(who);
    var when = el('a', 'pvc-bsky-time', timeAgo(post.record.createdAt || post.indexedAt));
    when.href = link;
    when.target = '_blank';
    when.rel = 'noopener';
    when.title = new Date(post.record.createdAt || post.indexedAt).toLocaleString();
    head.appendChild(when);
    art.appendChild(head);

    if (post.record.text) {
      var p = el('p', 'pvc-bsky-text');
      p.appendChild(richText(post.record));
      art.appendChild(p);
    }

    var media = renderMedia(post.embed, link);
    if (media) art.appendChild(media);

    var foot = el('footer', 'pvc-bsky-foot');
    foot.appendChild(el('span', null, '💬 ' + (post.replyCount || 0)));
    foot.appendChild(el('span', null, '🔁 ' + ((post.repostCount || 0) + (post.quoteCount || 0))));
    foot.appendChild(el('span', null, '❤️ ' + (post.likeCount || 0)));
    var open = el('a', 'pvc-bsky-open', 'View on Bluesky →');
    open.href = link;
    open.target = '_blank';
    open.rel = 'noopener';
    foot.appendChild(open);
    art.appendChild(foot);

    return art;
  }

  function showMessage(msg) {
    root.innerHTML = '';
    var p = el('p', 'pvc-bsky-status');
    p.appendChild(document.createTextNode(msg + ' '));
    var a = el('a', null, 'See our posts on Bluesky →');
    a.href = profileURL;
    a.target = '_blank';
    a.rel = 'noopener';
    p.appendChild(a);
    root.appendChild(p);
  }

  fetch(api)
    .then(function (r) {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.json();
    })
    .then(function (data) {
      // Skip replies to other people's threads so the feed reads cleanly
      var items = (data.feed || []).filter(function (it) {
        return !(it.reply && it.reply.parent && it.reply.parent.author &&
                 it.reply.parent.author.handle !== handle);
      }).slice(0, limit);
      if (!items.length) return showMessage('No posts yet.');
      root.innerHTML = '';
      items.forEach(function (it) { root.appendChild(renderItem(it)); });
      if (showMore) {
        var more = el('a', 'kawaii-btn kawaii-btn-secondary pvc-bsky-more', 'See more on Bluesky →');
        more.href = profileURL;
        more.target = '_blank';
        more.rel = 'noopener';
        root.appendChild(more);
      }
    })
    .catch(function () {
      showMessage("Couldn't load posts right now.");
    });
});
