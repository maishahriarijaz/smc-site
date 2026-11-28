(function(){
 /* UI polish: modal focus trap + focus return, offline banner, double-tap guard on submit buttons. */
  var SEL='a[href],button:not([disabled]),input:not([disabled]):not([type=hidden]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';
  function vis(el){ if(!el||el.hidden) return false; if(!el.getClientRects().length) return false; var cs=getComputedStyle(el); return cs.visibility!=='hidden'&&cs.display!=='none'; }
  function topModal(){ var n=document.querySelectorAll('[aria-modal="true"]'),b=null,i; for(i=0;i<n.length;i++){ if(vis(n[i])) b=n[i]; } return b; }
  var cur=null,ret=null,tm=0;
  function check(){
    var m=topModal();
    if(m&&m!==cur){
      cur=m; ret=m.contains(document.activeElement)?ret:document.activeElement;
      if(!m.contains(document.activeElement)){ if(!m.hasAttribute('tabindex')) m.setAttribute('tabindex','-1'); try{ m.focus({preventScroll:true}); }catch(e){} }
    } else if(!m&&cur){
      cur=null; var r=ret; ret=null;
      if(r&&document.contains(r)&&r.focus){ try{ r.focus({preventScroll:true}); }catch(e){} }
    }
  }
  function later(){ clearTimeout(tm); tm=setTimeout(check,80); }
  document.addEventListener('keydown',function(e){
    if(e.key!=='Tab'||!cur) return;
    var f=[].filter.call(cur.querySelectorAll(SEL),vis); if(!f.length){ e.preventDefault(); return; }
    var first=f[0],last=f[f.length-1],a=document.activeElement;
    if(!cur.contains(a)||(a===cur&&e.shiftKey)){ e.preventDefault(); (e.shiftKey?last:first).focus(); }
    else if(e.shiftKey&&a===first){ e.preventDefault(); last.focus(); }
    else if(!e.shiftKey&&a===last){ e.preventDefault(); first.focus(); }
  },true);
  var lastBtn=null,lastAt=0;
  document.addEventListener('click',function(e){
    var b=e.target&&e.target.closest?e.target.closest('button[type="submit"],input[type="submit"]'):null; if(!b) return;
    var now=Date.now(); if(b===lastBtn&&now-lastAt<800){ e.preventDefault(); e.stopImmediatePropagation(); return; }
    lastBtn=b; lastAt=now;
  },true);
  function boot(){
    var nb=document.createElement('div'); nb.id='smc-net'; nb.hidden=true; nb.setAttribute('role','status'); nb.setAttribute('aria-live','polite'); document.body.appendChild(nb);
    var hide=0;
    function net(off){ clearTimeout(hide); nb.className=off?'off':'on'; nb.textContent=off?'ইন্টারনেট নেই — সংযোগ ফিরলে আবার চেষ্টা করা হবে':'সংযোগ ফিরেছে'; nb.hidden=false; if(!off) hide=setTimeout(function(){ nb.hidden=true; },2500); }
    window.addEventListener('offline',function(){ net(true); }); window.addEventListener('online',function(){ net(false); });
    if(navigator.onLine===false) net(true);
    if(window.MutationObserver) new MutationObserver(later).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style','hidden','aria-hidden','open']});
    ['hcat','hbk','ht2','bk-g'].forEach(function(id){
      var el=document.getElementById(id); if(!el||el.children.length||!window.MutationObserver) return;
      var i,s; for(i=0;i<3;i++){ s=document.createElement('div'); s.className='smc-sk'; s.setAttribute('aria-hidden','true'); el.appendChild(s); }
      var mo=new MutationObserver(function(ms){ for(var k=0;k<ms.length;k++){ for(var j=0;j<ms[k].addedNodes.length;j++){ var n=ms[k].addedNodes[j]; if(!(n.classList&&n.classList.contains('smc-sk'))){ rm(); return; } } } });
      function rm(){ mo.disconnect(); [].slice.call(el.querySelectorAll('.smc-sk')).forEach(function(n){ n.remove(); }); }
      mo.observe(el,{childList:true}); setTimeout(rm,12000);
    });
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot); else boot();
})();
