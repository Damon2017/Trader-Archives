/* Trader-Archives 自用增强：阅读进度续读 + 本地收藏批注（零依赖，Gemini 方案 Muse 精简实现） */
(function () {
  'use strict';
  try {
    if (window.__TA_ENHANCE__) return;
    window.__TA_ENHANCE__ = true;
    var PKEY = 'ta-reading-progress', RKEY = 'ta-restore-y';
    var bookmarks = new Map(), drawer = null, drawerBody = null, fabBtn = null;

    function esc(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}
    function hash(s){var h=5381;for(var i=0;i<s.length;i++)h=((h<<5)+h+s.charCodeAt(i))>>>0;return h.toString(36);}
    function throttle(fn,w){var t=null,last=0;return function(){var n=Date.now(),r=w-(n-last);if(r<=0){last=n;fn();}else if(!t){t=setTimeout(function(){last=Date.now();t=null;fn();},r);}};}

    var css = '.ta-fab{position:fixed;right:16px;bottom:16px;z-index:9998;display:flex;flex-direction:column;align-items:flex-end;gap:8px;font-family:sans-serif}'
      + '.ta-btn{border:1px solid rgba(0,0,0,.15);background:rgba(255,253,248,.95);color:#2c241b;padding:7px 12px;border-radius:999px;font-size:12px;cursor:pointer;box-shadow:0 3px 10px rgba(0,0,0,.12)}'
      + '.ta-btn.primary{background:#2c241b;color:#fffdf8}'
      + '.ta-fav{position:absolute;top:8px;right:8px;z-index:3;border:1px solid rgba(0,0,0,.12);background:rgba(255,253,248,.92);color:#5c4f42;padding:3px 8px;border-radius:6px;font-size:12px;cursor:pointer}'
      + '.ta-fav.saved{background:#fef3c7;border-color:#d97706;color:#92400e;font-weight:600}'
      + '.ta-back{position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:9999;display:none;justify-content:flex-end}'
      + '.ta-back.open{display:flex}'
      + '.ta-drawer{width:420px;max-width:100vw;height:100%;background:#fffdf8;color:#2c241b;display:flex;flex-direction:column;font-family:sans-serif}'
      + '.ta-hd{padding:14px 16px;border-bottom:1px solid #e7e0d5;display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}'
      + '.ta-bd{flex:1;overflow-y:auto;padding:12px 16px;display:flex;flex-direction:column;gap:12px}'
      + '.ta-item{border:1px solid #e7e0d5;background:#fff;border-radius:8px;padding:10px 12px}'
      + '.ta-item a{font-size:13px;font-weight:600;color:#1d4ed8;text-decoration:none;word-break:break-word}'
      + '.ta-sum{font-size:12px;color:#5c4f42;line-height:1.5;margin:6px 0;word-break:break-word}'
      + '.ta-note{width:100%;box-sizing:border-box;border:1px solid #dfd6c9;border-radius:6px;padding:6px 8px;font-size:12px;min-height:44px;background:#fcfaf5}'
      + '.ta-mini{border:1px solid #d6cbbd;background:#fff;padding:4px 9px;border-radius:6px;font-size:12px;cursor:pointer}'
      + '.ta-mini.danger{color:#b91c1c;border-color:#fca5a5}';
    var st = document.createElement('style'); st.textContent = css;
    (document.head || document.documentElement).appendChild(st);

    /* 阅读进度 */
    function saveProgress(){
      try{
        var y = Math.round(window.scrollY || 0);
        if (y < 80) return;
        var anchor = '';
        var nodes = document.querySelectorAll('[id^="t-"],[id^="art-"],article[id],section[id],h2[id],h3[id]');
        for (var i=0;i<nodes.length;i++){ if (nodes[i].getBoundingClientRect().top <= 140) anchor = nodes[i].id; else break; }
        localStorage.setItem(PKEY, JSON.stringify({path: location.pathname+location.search, scrollY: y, anchorId: anchor, title: (document.title||'').slice(0,80), at: Date.now()}));
      }catch(_){}
    }
    function getProgress(){ try{ return JSON.parse(localStorage.getItem(PKEY) || 'null'); }catch(_){ return null; } }

    /* IndexedDB 收藏 */
    var dbP = null;
    function db(){
      if (dbP) return dbP;
      dbP = new Promise(function(res, rej){
        if (!window.indexedDB) return rej(new Error('no idb'));
        var r = indexedDB.open('ta-db', 1);
        r.onupgradeneeded = function(e){ var d=e.target.result; if(!d.objectStoreNames.contains('bookmarks')) d.createObjectStore('bookmarks',{keyPath:'id'}); };
        r.onsuccess = function(e){ res(e.target.result); };
        r.onerror = function(e){ rej(e.target.error); };
      });
      return dbP;
    }
    function tx(mode, fn){
      return db().then(function(d){ return new Promise(function(res, rej){
        var req = fn(d.transaction('bookmarks', mode).objectStore('bookmarks'));
        req.onsuccess = function(){ res(req.result); };
        req.onerror = function(){ rej(req.error); };
      });});
    }
    function loadAll(){ return tx('readonly', function(s){ return s.getAll(); }).then(function(list){ (list||[]).forEach(function(b){ bookmarks.set(b.id,b); }); }); }
    function put(b){ return tx('readwrite', function(s){ return s.put(b); }).then(function(){ bookmarks.set(b.id,b); }); }
    function del(id){ return tx('readwrite', function(s){ return s.delete(id); }).then(function(){ bookmarks.delete(id); }); }

    function cardInfo(el){
      var text = (el.innerText||'').replace(/\s+/g,' ').trim();
      var cid = el.id || ('h-'+hash(text.slice(0,120)));
      var hd = el.querySelector('h1,h2,h3,h4');
      return { id: location.pathname+'#'+cid,
        url: location.pathname+location.search+(el.id?('#'+el.id):''),
        title: ((hd?hd.innerText:document.title)||location.pathname).replace(/\s+/g,' ').trim().slice(0,80),
        summary: text.slice(0,180), createdAt: new Date().toISOString(), note: '' };
    }
    function favUI(btn, saved){ btn.className = 'ta-fav'+(saved?' saved':''); btn.textContent = saved ? '★ 已收藏' : '☆ 收藏'; }
    function updateFab(){ if (fabBtn) fabBtn.textContent = bookmarks.size ? ('我的收藏 ('+bookmarks.size+')') : '我的收藏'; }

    function bindCards(){
      try{
        var els = document.querySelectorAll('article,[id^="t-"],[id^="art-"],.card,.tweet-card,.post-card');
        els.forEach(function(el){
          if (el.dataset.taBound) return;
          if (el.closest('.ta-back') || el.closest('.ta-fab')) return;
          if (el.parentElement && el.parentElement.closest('[data-ta-bound="1"]')) return;
          if ((el.innerText||'').trim().length < 24) return;
          el.dataset.taBound = '1';
          if (getComputedStyle(el).position === 'static') el.style.position = 'relative';
          var info = cardInfo(el);
          var btn = document.createElement('button');
          btn.type = 'button'; btn.dataset.taId = info.id;
          favUI(btn, bookmarks.has(info.id));
          btn.addEventListener('click', function(e){
            e.preventDefault(); e.stopPropagation();
            if (bookmarks.has(info.id)) del(info.id).then(function(){ favUI(btn,false); updateFab(); renderDrawer(); }).catch(function(){});
            else put(cardInfo(el)).then(function(){ favUI(btn,true); updateFab(); renderDrawer(); }).catch(function(){});
          });
          el.appendChild(btn);
        });
      }catch(_){}
    }

    function download(name, content, type){
      var a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([content],{type:type}));
      a.download = name; document.body.appendChild(a); a.click(); a.remove();
    }
    function exportBm(fmt){
      var items = Array.from(bookmarks.values()).sort(function(a,b){ return (b.createdAt||'').localeCompare(a.createdAt||''); });
      var d = new Date().toISOString().slice(0,10).replace(/-/g,'');
      if (fmt === 'json') return download('trader-bookmarks-'+d+'.json', JSON.stringify(items,null,2), 'application/json');
      var lines = ['# Trader-Archives 收藏 '+d,''];
      items.forEach(function(b,i){ lines.push('## '+(i+1)+'. ['+(b.title||'')+']('+(b.url||'')+')','- 时间: '+(b.createdAt||'')); if(b.summary)lines.push('- 摘要: '+b.summary); if(b.note)lines.push('- 笔记: '+b.note); lines.push(''); });
      download('trader-bookmarks-'+d+'.md', lines.join('\n'), 'text/markdown');
    }

    function renderDrawer(){
      if (!drawerBody) return;
      var items = Array.from(bookmarks.values()).sort(function(a,b){ return (b.createdAt||'').localeCompare(a.createdAt||''); });
      if (!items.length){ drawerBody.innerHTML = '<div style="text-align:center;color:#8c7d6b;margin-top:40px">暂无收藏，点击卡片右上角「☆ 收藏」添加。</div>'; return; }
      drawerBody.innerHTML = '';
      items.forEach(function(b){
        var card = document.createElement('div'); card.className = 'ta-item';
        card.innerHTML = '<a href="'+esc(b.url)+'">'+esc(b.title||b.url)+'</a>'
          + '<div class="ta-sum">'+esc(b.summary||'')+'</div>'
          + '<div style="font-size:11px;color:#8c7d6b">'+esc((b.createdAt||'').slice(0,16).replace('T',' '))+'</div>'
          + '<textarea class="ta-note" placeholder="添加批注...">'+esc(b.note||'')+'</textarea>'
          + '<div style="display:flex;justify-content:flex-end;gap:6px;margin-top:6px"><button class="ta-mini save">保存笔记</button><button class="ta-mini danger del">删除</button></div>';
        card.querySelector('.save').addEventListener('click', function(){
          var u = Object.assign({}, b, {note: card.querySelector('.ta-note').value});
          put(u).then(function(){ card.querySelector('.save').textContent = '已保存'; }).catch(function(){});
        });
        card.querySelector('.del').addEventListener('click', function(){
          del(b.id).then(function(){ updateFab(); renderDrawer();
            document.querySelectorAll('.ta-fav[data-ta-id]').forEach(function(x){ if(x.dataset.taId===b.id) favUI(x,false); });
          }).catch(function(){});
        });
        drawerBody.appendChild(card);
      });
    }

    function buildUI(){
      var wrap = document.createElement('div'); wrap.className = 'ta-fab';
      var p = getProgress(), cur = location.pathname+location.search;
      if (p && p.path && p.path !== cur){
        var rb = document.createElement('button'); rb.className = 'ta-btn primary'; rb.textContent = '继续上次阅读'; rb.title = p.title||p.path;
        rb.addEventListener('click', function(){ try{ if(p.scrollY) sessionStorage.setItem(RKEY,String(p.scrollY)); }catch(_){} location.href = p.path+(p.anchorId?('#'+p.anchorId):''); });
        wrap.appendChild(rb);
      } else if (p && p.scrollY > 120 && Math.abs((window.scrollY||0)-p.scrollY) > 120){
        var bb = document.createElement('button'); bb.className = 'ta-btn primary'; bb.textContent = '回到上次位置';
        bb.addEventListener('click', function(){ window.scrollTo({top:p.scrollY,behavior:'smooth'}); bb.remove(); });
        wrap.appendChild(bb);
      }
      fabBtn = document.createElement('button'); fabBtn.className = 'ta-btn'; fabBtn.textContent = '我的收藏';
      fabBtn.addEventListener('click', function(){ drawer.classList.add('open'); renderDrawer(); });
      wrap.appendChild(fabBtn);
      drawer = document.createElement('div'); drawer.className = 'ta-back';
      drawer.innerHTML = '<div class="ta-drawer"><div class="ta-hd"><strong>我的收藏与批注</strong><span>'
        + '<button class="ta-mini ej">导出 JSON</button> <button class="ta-mini em">导出 MD</button> <button class="ta-mini close">关闭</button></span></div>'
        + '<div class="ta-bd"></div></div>';
      drawerBody = drawer.querySelector('.ta-bd');
      drawer.querySelector('.ej').addEventListener('click', function(){ exportBm('json'); });
      drawer.querySelector('.em').addEventListener('click', function(){ exportBm('md'); });
      drawer.querySelector('.close').addEventListener('click', function(){ drawer.classList.remove('open'); });
      drawer.addEventListener('click', function(e){ if (e.target === drawer) drawer.classList.remove('open'); });
      document.body.appendChild(wrap);
      document.body.appendChild(drawer);
    }

    function init(){
      if (!document.body) return;
      try{
        var ry = sessionStorage.getItem(RKEY);
        if (ry){ sessionStorage.removeItem(RKEY); var y=parseInt(ry,10); if(y>0) setTimeout(function(){ window.scrollTo({top:y,behavior:'smooth'}); },150); }
      }catch(_){}
      buildUI();
      window.addEventListener('scroll', throttle(saveProgress,500), {passive:true});
      window.addEventListener('pagehide', saveProgress);
      loadAll().then(function(){ updateFab(); bindCards(); }).catch(bindCards);
      if (window.MutationObserver) new MutationObserver(throttle(bindCards,400)).observe(document.body,{childList:true,subtree:true});
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
  } catch (_) {}
})();
