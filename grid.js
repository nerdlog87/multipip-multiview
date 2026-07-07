(function(){
  var sources=[];
  var pipWin=null;
  var currentMain=null;   // 메인(스포트라이트) 대상 uid
  var topZ=10;
  var uidSeq=0;
  // 창 식별 + 창 간 통신(BroadcastChannel) — 여러 창으로 방송 주고받기
  var myId="w"+Math.random().toString(36).slice(2,9);
  var myNum=1;
  var peers={};               // id -> {num, ts}
  var bc=("BroadcastChannel" in window)?new BroadcastChannel("multipip"):null;
  function _now(){ return Date.now(); }
  function prunePeers(){ var t=_now(); for(var k in peers){ if(t-peers[k].ts>6000) delete peers[k]; } }
  function usedNums(){ prunePeers(); var u={}; for(var k in peers) u[peers[k].num]=1; return u; }
  function pickNum(){ var u=usedNums(), n=1; while(u[n]) n++; return n; }
  function setWinTitle(){ try{ document.title="멀티뷰 #"+myNum; }catch(e){} }
  function bcSend(o){ if(bc){ try{ bc.postMessage(o); }catch(e){} } }
  if(bc){
    bc.onmessage=function(ev){
      var m=ev.data; if(!m) return;
      if(m.t==="hello"){ peers[m.id]={num:m.num, ts:_now()}; bcSend({t:"hi", id:myId, num:myNum}); }
      else if(m.t==="hi"){ peers[m.id]={num:m.num, ts:_now()}; }
      else if(m.t==="bye"){ delete peers[m.id]; }
      else if(m.t==="add" && m.target===myId && m.src){ addUrl(m.src, true); try{ window.focus(); }catch(e){} }
    };
  }
  (function presence(){
    bcSend({t:"hello", id:myId, num:myNum});
    setTimeout(function(){ myNum=pickNum(); setWinTitle(); bcSend({t:"hello", id:myId, num:myNum}); }, 400);
    setInterval(function(){ bcSend({t:"hello", id:myId, num:myNum}); }, 2500);
    window.addEventListener("pagehide", function(){ bcSend({t:"bye", id:myId}); });
    window.addEventListener("beforeunload", function(){ bcSend({t:"bye", id:myId}); });
    setWinTitle();
  })();
  var host=location.hostname||"localhost";
  var board=document.getElementById("board");
  var boardAnchor=document.createComment("board-anchor");
  var hasHls=(typeof window.Hls!=="undefined" && window.Hls.isSupported && window.Hls.isSupported());

  // 설정 + 방송별 음량 기억 (localStorage 영구 저장)
  var SETTINGS_KEY="mmv_settings", VOL_KEY="mmv_volumes";
  function loadSettings(){ try{ return Object.assign({defaultVolume:50, rememberPerChannel:true}, JSON.parse(localStorage.getItem(SETTINGS_KEY)||"{}")); }catch(e){ return {defaultVolume:50, rememberPerChannel:true}; } }
  function saveSettings(){ try{ localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings)); }catch(e){} }
  var settings=loadSettings();
  function loadVolMap(){ try{ return JSON.parse(localStorage.getItem(VOL_KEY)||"{}"); }catch(e){ return {}; } }
  function channelKey(s){ return (s.type||"")+":"+(s.id||""); }
  function initialVolume(s){ if(settings.rememberPerChannel){ var m=loadVolMap(), k=channelKey(s); if(m[k]!=null) return m[k]; } return settings.defaultVolume; }
  function rememberVolume(tile){ if(!settings.rememberPerChannel || !tile || !tile._src || !tile._vol) return; try{ var m=loadVolMap(); m[channelKey(tile._src)]=parseInt(tile._vol.value,10); localStorage.setItem(VOL_KEY, JSON.stringify(m)); }catch(e){} }

  // 레이아웃 저장/불러오기 (창별 방송 구성 + 배치)
  var LAYOUT_KEY="mmv_layouts";
  function loadLayouts(){ try{ return JSON.parse(localStorage.getItem(LAYOUT_KEY)||"{}"); }catch(e){ return {}; } }
  function saveLayouts(m){ try{ localStorage.setItem(LAYOUT_KEY, JSON.stringify(m)); }catch(e){} }
  function refreshLayoutList(){
    var sel=document.getElementById("layoutList"); if(!sel) return;
    var m=loadLayouts(), names=Object.keys(m); sel.innerHTML="";
    if(!names.length){ var o=document.createElement("option"); o.value=""; o.textContent="(저장된 레이아웃 없음)"; sel.appendChild(o); return; }
    names.forEach(function(nm){ var o=document.createElement("option"); o.value=nm; o.textContent=nm; sel.appendChild(o); });
  }
  function saveLayout(name){
    if(!name) return;
    var W=board.clientWidth||1, H=board.clientHeight||1;
    var items=sources.map(function(s){
      var tl=board.querySelector('.tile[data-uid="'+s.uid+'"]'), r={raw:s.raw};
      if(tl){ r.x=tl.offsetLeft/W; r.y=tl.offsetTop/H; r.w=tl.offsetWidth/W; r.h=tl.offsetHeight/H; }
      return r;
    });
    var m=loadLayouts(); m[name]={items:items, ts:Date.now()}; saveLayouts(m); refreshLayoutList();
  }
  function loadLayout(name){
    var m=loadLayouts(), L=m[name]; if(!L) return;
    Array.prototype.slice.call(board.querySelectorAll(".tile")).forEach(function(t){ if(t._hls){ try{t._hls.destroy();}catch(e){} } });
    sources=[]; currentMain=null; board.innerHTML=""; renderList(); syncButtons();
    L.items.forEach(function(it){ addUrl(it.raw, true); });
    var W=board.clientWidth||1, H=board.clientHeight||1, tls=board.querySelectorAll(".tile");
    L.items.forEach(function(it,i){ var tl=tls[i]; if(tl && it.w){ place(tl, it.x*W, it.y*H, it.w*W, it.h*H); } });
    syncSize();
  }
  function delLayout(name){ var m=loadLayouts(); delete m[name]; saveLayouts(m); refreshLayoutList(); }

  function copyStylesTo(doc){
    var txt=Array.prototype.slice.call(document.querySelectorAll("style")).map(function(s){return s.textContent;}).join("\n");
    var st=doc.createElement("style"); st.textContent=txt; doc.head.appendChild(st);
  }

  var hint=document.getElementById("hlsHint");
  if(hint) hint.textContent=hasHls
    ? "유튜브·트위치·SOOP·치지직·mp4·m3u8 지원."
    : "유튜브·트위치·SOOP·mp4 지원. m3u8/치지직은 hls.min.js 필요(README 참고).";

  function parseSource(raw){
    var url=(raw||"").trim(); if(!url) return null;
    var yt=url.match(/(?:youtube\.com\/(?:watch\?v=|live\/|embed\/)|youtu\.be\/)([\w-]{6,})/);
    if(yt) return {type:"youtube",id:yt[1],label:"YouTube · "+yt[1],raw:url};
    var tw=url.match(/twitch\.tv\/([A-Za-z0-9_]+)/);
    if(tw) return {type:"twitch",id:tw[1],label:"Twitch · "+tw[1],raw:url};
    var sp=url.match(/(?:sooplive\.com|sooplive\.co\.kr|afreecatv\.com)\/(?:station\/)?([A-Za-z0-9_]+)(?:\/(\d+))?/);
    if(sp && ["player","live","embed","station","video"].indexOf(sp[1])<0) return {type:"soop",id:sp[1],bno:(sp[2]||""),label:"SOOP · "+sp[1],raw:url};
    if(/chzzk\.naver\.com/.test(url)){
      var cid=(url.match(/([0-9a-fA-F]{20,})/)||[])[1]||"";
      return {type:"chzzk",id:cid,label:"치지직 · "+(cid?cid.slice(0,8):"?"),raw:url};
    }
    if(/^https?:\/\//.test(url)) return {type:"video",id:url,label:url.split("/").pop()||url,raw:url};
    return null;
  }
  function embedUrl(s){
    if(s.type==="youtube") return "https://www.youtube.com/embed/"+s.id+"?enablejsapi=1&autoplay=1&playsinline=1&controls=0&modestbranding=1&rel=0&fs=0&iv_load_policy=3&origin="+encodeURIComponent(location.origin);
    if(s.type==="twitch") return "https://player.twitch.tv/?channel="+s.id+"&parent="+host+"&autoplay=true";
    if(s.type==="soop") return "https://play.sooplive.com/"+s.id+"/embed";
    return s.raw;
  }

  // 라벨(방송 제목/채널명) 갱신 — 리스트와 타일 상단바 둘 다
  function setLabel(s, label){
    s.label=label;
    renderList();
    var tl=board.querySelector('.tile[data-uid="'+s.uid+'"]');
    if(tl && tl._title) tl._title.textContent=label;
  }
  // 유튜브 제목 가져오기 (oEmbed, 키 불필요)
  function fetchYoutubeTitle(s){
    fetch("https://www.youtube.com/oembed?format=json&url=https://www.youtube.com/watch?v="+s.id)
      .then(function(r){ return r.ok?r.json():null; })
      .then(function(j){ if(j && j.title) setLabel(s, "YouTube · "+j.title); })
      .catch(function(){});
  }

  // 치지직: 비공식 API로 라이브 m3u8 + 채널명
  async function fetchChzzkDetail(channelId){
    var r=await fetch("https://api.chzzk.naver.com/service/v2/channels/"+channelId+"/live-detail",{headers:{"Accept":"application/json"}});
    var j=await r.json();
    var c=j&&j.content; if(!c) return {path:null,name:null};
    var name=(c.channel&&c.channel.channelName)||null;
    var path=null;
    if(c.livePlaybackJson){
      var pb=(typeof c.livePlaybackJson==="string")?JSON.parse(c.livePlaybackJson):c.livePlaybackJson;
      var media=(pb&&pb.media)||[];
      var hls=media.filter(function(m){return m.mediaId==="HLS";})[0]
            || media.filter(function(m){return (m.protocol||"").toUpperCase()==="HLS";})[0]
            || media[0];
      path=hls?hls.path:null;
    }
    return {path:path,name:name};
  }
  function loadChzzk(s, video, tile){
    if(!s.id){ console.warn("[MultiPiP] 치지직 channelId 추출 실패"); return; }
    fetchChzzkDetail(s.id).then(function(d){
      if(d.name) setLabel(s, "치지직 · "+d.name);
      if(!d.path){ console.warn("[MultiPiP] 치지직 스트림 못 가져옴(오프라인?)", s.id); return; }
      if(hasHls){ var h=new window.Hls(); h.loadSource(d.path); h.attachMedia(video); tile._hls=h; }
      else { video.src=d.path; }
    }).catch(function(e){ console.warn("[MultiPiP] 치지직 오류", e); });
  }

  // SOOP: 비공식 API로 현재 라이브 방송번호(BNO) — 임베드 폴백용
  async function fetchSoopBno(bjId){
    var r=await fetch("https://live.sooplive.co.kr/afreeca/player_live_api.php",{
      method:"POST", headers:{"Content-Type":"application/x-www-form-urlencoded"}, body:"bid="+encodeURIComponent(bjId)
    });
    var j=await r.json();
    return (j&&j.CHANNEL&&j.CHANNEL.BNO)?j.CHANNEL.BNO:null;
  }
  function soopBase(raw){ var m=(raw||"").match(/^https?:\/\/[^/]+/); return m?m[0]:"https://play.sooplive.com"; }
  function loadSoop(s, iframe){
    var base=soopBase(s.raw), id=s.id;
    if(s.bno){ iframe.src=base+"/"+id+"/"+s.bno+"/embed?autoPlay=true"; return; }
    fetchSoopBno(id).then(function(bno){
      iframe.src=(bno && String(bno)!=="0") ? base+"/"+id+"/"+bno+"/embed?autoPlay=true" : base+"/"+id+"/embed?autoPlay=true";
    }).catch(function(e){ console.warn("[MultiPiP] SOOP 오류", e); iframe.src=base+"/"+id+"/embed?autoPlay=true"; });
  }

  // SOOP: 비공식 API로 라이브 HLS(m3u8) + 토큰(AID) 직접 획득 → 치지직처럼 video로 깔끔 재생
  var SOOP_API="https://live.sooplive.com/afreeca/player_live_api.php";
  var SOOP_CDNS=["gcp_cdn","gs_cdn_pc_web","gs_cdn_mobile_web","lg_cdn_pc_web","lg_cdn_mobile_web","azure_cdn","aws_cf"];
  var SOOP_COMMON={from_api:"0", mode:"landing", player_type:"html5", stream_type:"common"};
  function soopForm(o){ return Object.keys(o).map(function(k){return encodeURIComponent(k)+"="+encodeURIComponent(o[k]);}).join("&"); }
  function soopPost(obj){
    return fetch(SOOP_API,{method:"POST",credentials:"include",
      headers:{"Content-Type":"application/x-www-form-urlencoded"}, body:soopForm(obj)}).then(function(r){return r.json();});
  }
  function soopMapCdn(c){ if(c==="gs_cdn")return "gs_cdn_pc_web"; if(c==="lg_cdn")return "lg_cdn_pc_web"; return c; }
  function soopPresetScore(p){
    var s=((p&&p.label)||"")+" "+((p&&p.name)||"");
    var m=s.match(/(\d{3,4})/); var n=m?parseInt(m[1],10):0;
    if(/original|원본/i.test(s)) n=Math.max(n,5000);
    return n;
  }
  async function soopGetAid(bid, bno, quality){
    var j=await soopPost(Object.assign({}, SOOP_COMMON, {type:"aid", bid:bid, bno:bno, pwd:"", quality:quality}));
    var c=(j&&j.CHANNEL)||{}; return {aid:c.AID||null, result:c.RESULT};
  }
  async function soopGetViewUrl(rmd, bno, quality, cdns){
    for(var i=0;i<cdns.length;i++){
      try{
        var u=rmd.replace(/\/$/,"")+"/broad_stream_assign.html?return_type="+encodeURIComponent(cdns[i])
              +"&broad_key="+encodeURIComponent(bno+"-common-"+quality+"-hls");
        var r=await fetch(u,{credentials:"include"}); var j=await r.json();
        if(j&&j.view_url) return j.view_url;
      }catch(e){}
    }
    return null;
  }
  // 방송 정보 + 제공 화질 목록(VIEWPRESET) 획득
  async function fetchSoopMeta(bid, bnoHint){
    var j1=await soopPost(Object.assign({}, SOOP_COMMON, {type:"live", bid:bid, bno:bnoHint||"", pwd:""}));
    var ch=(j1&&j1.CHANNEL)||{};
    var bno=ch.BNO||bnoHint;
    if(!bno){ return {error:(ch.RESULT===-6?"구독자 전용 방송":"오프라인 또는 방송 없음")}; }
    if(ch.BPWD==="Y"){ return {error:"비밀번호가 걸린 방송"}; }
    var rmd=ch.RMD||"https://livestream-manager.sooplive.com";
    var name=ch.BJNICK||ch.TITLE||null;
    var presets=(ch.VIEWPRESET||[]).filter(function(p){ return p && p.name && p.name!=="auto"; });
    var quals=presets.map(function(p){ return {name:p.name, res:(parseInt(p.label_resolution,10)||parseInt(p.label,10)||soopPresetScore(p))}; });
    quals.sort(function(a,b){ return b.res-a.res; });
    if(!quals.length){ quals=[{name:"original",res:9999},{name:"master",res:0}]; }
    var cdns=[]; if(ch.CDN) cdns.push(soopMapCdn(ch.CDN)); SOOP_CDNS.forEach(function(c){ if(cdns.indexOf(c)<0) cdns.push(c); });
    return {bid:bid, bno:bno, rmd:rmd, name:name, cdns:cdns, quals:quals};
  }
  async function soopResolveStream(meta, qname){
    var tk=await soopGetAid(meta.bid, meta.bno, qname);
    if(!tk.aid) return null;
    var path=await soopGetViewUrl(meta.rmd, meta.bno, qname, meta.cdns);
    if(!path) return null;
    return {path:path, aid:tk.aid};
  }
  // 스트림을 붙이고 실제 재생 해상도(높이)를 돌려준다(타임아웃 6초)
  function attachHlsQuery(video, tile, url, extraQuery, preferHigh){
    if(hasHls){
      var cfg={};
      if(extraQuery){ cfg.xhrSetup=function(xhr,u){ var sep=(u.indexOf("?")>=0)?"&":"?"; xhr.open("GET", u+sep+extraQuery, true); }; }
      if(preferHigh){ cfg.capLevelToPlayerSize=false; cfg.startLevel=-1; }
      var h=new window.Hls(cfg);
      if(preferHigh){
        h.on(window.Hls.Events.MANIFEST_PARSED, function(){
          if(h.levels && h.levels.length){
            h.startLevel=h.levels.length-1; h.currentLevel=h.levels.length-1;
          }
        });
      }
      h.loadSource(url); h.attachMedia(video); tile._hls=h;
    } else {
      video.src=url+(extraQuery?((url.indexOf("?")>=0?"&":"?")+extraQuery):"");
    }
  }

  function soopAttachProbe(video, tile, path, aid){
    return new Promise(function(resolve){
      var done=false;
      function fin(){ if(done) return; done=true; resolve(video.videoHeight||0); }
      video.addEventListener("loadedmetadata", fin, {once:true});
      setTimeout(fin, 6000);
      attachHlsQuery(video, tile, path, "aid="+encodeURIComponent(aid), true);
    });
  }
  // 높은 화질부터 실제로 틀어보고, 라벨 대비 많이 깎이면 한 단계 낮춰 재시도 → 실제 최고화질 안착
  async function loadSoopHls(s, video, tile){
    setLabel(s, "SOOP · 연결 중…");
    var meta;
    try{ meta=await fetchSoopMeta(s.id, s.bno); }catch(e){ meta={error:"네트워크 오류"}; }
    if(!meta || meta.error){ console.warn("[MultiPiP] SOOP 메타 실패:", meta&&meta.error, "→ 임베드로 대체"); soopFallbackEmbed(s, tile); return; }
    setLabel(s, "SOOP · "+(meta.name||s.id));
    var accepted=false;
    for(var i=0;i<meta.quals.length;i++){
      var q=meta.quals[i];
      var rs=await soopResolveStream(meta, q.name);
      if(!rs) continue;
      if(tile._hls){ try{tile._hls.destroy();}catch(e){} tile._hls=null; }
      var h=await soopAttachProbe(video, tile, rs.path, rs.aid);
      var target=q.res||0, isLast=(i===meta.quals.length-1);
      if(h>0 && (target===0 || h>=target*0.75 || isLast)){ accepted=true; break; }
    }
    if(!accepted){ console.warn("[MultiPiP] SOOP 적정 화질 못 찾음 → 임베드로 대체"); soopFallbackEmbed(s, tile); }
  }
  function soopFallbackEmbed(s, tile){
    var d=board.ownerDocument;
    var media=tile.querySelector(".media"); if(!media) return;
    if(tile._hls){ try{tile._hls.destroy();}catch(e){} tile._hls=null; }
    media.innerHTML="";
    var ifr=d.createElement("iframe");
    ifr.allow="autoplay; encrypted-media; picture-in-picture; fullscreen";
    ifr.referrerPolicy="strict-origin-when-cross-origin";
    loadSoop(s, ifr);
    media.appendChild(ifr); tile._el=ifr;
    if(tile._vol){ tile._vol.disabled=true; tile._vol.oninput=null; tile._vol.title="임베드 영상은 플레이어 내부 볼륨을 사용하세요"; }
    if(tile._mute){ tile._mute.disabled=true; tile._mute.title="임베드 영상은 플레이어 내부 볼륨을 사용하세요"; }
  }

  // 트위치: GraphQL로 재생 토큰 발급 → usher 마스터 m3u8 → video 직접 재생
  var TWITCH_CID="kimne78kx3ncx6brgo4mv6wki5h1ko";
  async function fetchTwitchToken(login){
    var q="query PlaybackAccessToken_Template($login: String!, $isLive: Boolean!, $vodID: ID!, $isVod: Boolean!, $playerType: String!) {  streamPlaybackAccessToken(channelName: $login, params: {platform: \"web\", playerBackend: \"mediaplayer\", playerType: $playerType}) @include(if: $isLive) {    value    signature    __typename  }  videoPlaybackAccessToken(id: $vodID, params: {platform: \"web\", playerBackend: \"mediaplayer\", playerType: $playerType}) @include(if: $isVod) {    value    signature    __typename  }}";
    var body={operationName:"PlaybackAccessToken_Template", query:q,
      variables:{isLive:true, login:login, isVod:false, vodID:"", playerType:"site"}};
    var r=await fetch("https://gql.twitch.tv/gql",{method:"POST",
      headers:{"Client-ID":TWITCH_CID,"Content-Type":"application/json"}, body:JSON.stringify(body)});
    if(!r.ok) console.warn("[MultiPiP] 트위치 gql 상태:", r.status);
    var j=await r.json();
    var t=j&&j.data&&j.data.streamPlaybackAccessToken;
    if(!(t&&t.value&&t.signature)){ console.warn("[MultiPiP] 트위치 토큰 없음:", JSON.stringify(j).slice(0,400)); return null; }
    return {token:t.value,sig:t.signature};
  }
  function loadTwitchHls(s, video, tile){
    setLabel(s, "트위치 · "+s.id);
    fetchTwitchToken(s.id).then(function(t){
      if(!t){ console.warn("[MultiPiP] 트위치 토큰 실패 → 임베드로 대체"); twitchFallbackEmbed(s, tile); return; }
      var p=Math.floor(Math.random()*8999999)+1000000;
      var u="https://usher.ttvnw.net/api/channel/hls/"+encodeURIComponent(s.id)+".m3u8"
        +"?client_id="+TWITCH_CID
        +"&token="+encodeURIComponent(t.token)
        +"&sig="+encodeURIComponent(t.sig)
        +"&allow_source=true&allow_audio_only=true&fast_bread=true&playlist_include_framerate=true"
        +"&player_backend=mediaplayer&supported_codecs=h264&p="+p;
      attachHlsQuery(video, tile, u, null, true);
    }).catch(function(e){ console.warn("[MultiPiP] 트위치 오류 → 임베드로 대체", e); twitchFallbackEmbed(s, tile); });
  }
  function twitchFallbackEmbed(s, tile){
    var d=board.ownerDocument;
    var media=tile.querySelector(".media"); if(!media) return;
    if(tile._hls){ try{tile._hls.destroy();}catch(e){} tile._hls=null; }
    media.innerHTML="";
    var ifr=d.createElement("iframe");
    ifr.allow="autoplay; encrypted-media; picture-in-picture; fullscreen";
    ifr.referrerPolicy="strict-origin-when-cross-origin";
    ifr.src=embedUrl(s);
    media.appendChild(ifr); tile._el=ifr;
    if(tile._vol){ tile._vol.disabled=true; tile._vol.oninput=null; tile._vol.title="임베드 영상은 플레이어 내부 볼륨을 사용하세요"; }
    if(tile._mute){ tile._mute.disabled=true; tile._mute.title="임베드 영상은 플레이어 내부 볼륨을 사용하세요"; }
  }

  var listEl=document.getElementById("list");
  function renderList(){
    listEl.innerHTML="";
    sources.forEach(function(s){
      var d=document.createElement("div"); d.className="item";
      var b=document.createElement("span");
      b.className="badge "+(s.type==="youtube"?"b-yt":s.type==="twitch"?"b-tw":s.type==="chzzk"?"b-cz":s.type==="soop"?"b-sp":"b-vid");
      b.textContent=s.type==="youtube"?"YT":s.type==="twitch"?"TW":s.type==="chzzk"?"CHZ":s.type==="soop"?"SOOP":"VID";
      var n=document.createElement("span"); n.className="name"; n.textContent=s.label;
      var cp=document.createElement("button"); cp.className="copy"; cp.textContent="복사"; cp.title="방송 주소 복사";
      cp.onclick=function(){ copyText(s.raw, cp); };
      var x=document.createElement("button"); x.className="del"; x.textContent="✕";
      x.onclick=function(){ removeSource(s.uid); };
      d.append(b,n,cp,x); listEl.appendChild(d);
    });
  }
  function syncButtons(){
    var has=sources.length>0;
    ["fs","pip","grid","spot","clear"].forEach(function(id){ document.getElementById(id).disabled=!has; });
  }
  function addUrl(raw,quiet){
    var s=parseSource(raw);
    if(!s){ if(!quiet) alert("인식할 수 없는 주소예요. YouTube/Twitch/SOOP/치지직 링크나 http(s) 영상 URL을 넣어주세요."); return; }
    if(s.type==="chzzk" && !hasHls){ if(!quiet) alert("치지직 재생에는 hls.min.js가 필요해요. 폴더에 파일을 넣고 새로고침해주세요."); return; }
    if(s.type==="video" && /\.m3u8(\?|$)/.test(s.raw) && !hasHls){
      if(!quiet) alert("m3u8 재생에는 hls.min.js가 필요해요. 폴더에 파일을 넣고 확장을 새로고침해주세요."); return;
    }
    s.uid=(++uidSeq);
    sources.push(s); renderList(); syncButtons();
    document.getElementById("url").value="";
    ensureTbar();
    board.appendChild(makeTile(s));
    arrangeGrid();
    if(s.type==="youtube") fetchYoutubeTitle(s);
  }
  function removeSource(uid){
    var idx=-1; sources.forEach(function(s,i){ if(s.uid===uid) idx=i; });
    if(idx<0) return;
    sources.splice(idx,1);
    var tl=board.querySelector('.tile[data-uid="'+uid+'"]');
    if(tl){ if(tl._hls){ try{tl._hls.destroy();}catch(e){} } tl.remove(); }
    (function bindSettings(){
    var dv=document.getElementById("setDefaultVol"), rm=document.getElementById("setRemember"), cv=document.getElementById("setClearVol");
    if(dv){ dv.value=settings.defaultVolume; dv.onchange=function(){ var v=Math.max(0,Math.min(100,parseInt(this.value,10)||0)); settings.defaultVolume=v; this.value=v; saveSettings(); }; }
    if(rm){ rm.checked=settings.rememberPerChannel; rm.onchange=function(){ settings.rememberPerChannel=this.checked; saveSettings(); }; }
    if(cv){ cv.onclick=function(){ try{ localStorage.removeItem(VOL_KEY); }catch(e){} cv.textContent="초기화됨 ✓"; setTimeout(function(){ cv.textContent="기억된 음량 모두 초기화"; },1500); }; }
    var ln=document.getElementById("layoutName"), ls=document.getElementById("layoutSave"),
        lst=document.getElementById("layoutList"), llo=document.getElementById("layoutLoad"), ldl=document.getElementById("layoutDel");
    if(ls&&ln){ ls.onclick=function(){ var nm=(ln.value||"").trim(); if(!nm){ alert("레이아웃 이름을 입력하세요."); return; } saveLayout(nm); ln.value=""; ls.textContent="저장됨 ✓"; setTimeout(function(){ ls.textContent="현재 구성 저장"; },1200); }; }
    if(llo&&lst){ llo.onclick=function(){ if(lst.value) loadLayout(lst.value); }; }
    if(ldl&&lst){ ldl.onclick=function(){ if(lst.value && confirm("'"+lst.value+"' 레이아웃을 삭제할까요?")) delLayout(lst.value); }; }
    refreshLayoutList();
  })();
  renderList(); syncButtons();
    if(sources.length) arrangeGrid(); else board.innerHTML="";
  }
  function gridBase(){ return (window.chrome&&chrome.runtime&&chrome.runtime.getURL)?chrome.runtime.getURL("grid.html"):location.pathname; }
  function popOutNew(s){ window.open(gridBase()+"?src="+encodeURIComponent(s.raw), "_blank", "popup=yes,width=1280,height=760"); }
  function closeSendMenu(){ var ex=document.querySelector(".sendmenu"); if(ex) ex.remove(); document.removeEventListener("mousedown", _smOutside, true); }
  function _smOutside(e){ var mn=document.querySelector(".sendmenu"); if(mn && !mn.contains(e.target)) closeSendMenu(); }
  // ⤴ : 이 방송을 어느 창으로 보낼지 선택하는 메뉴
  function showSendMenu(s, x, y){
    closeSendMenu(); prunePeers();
    var d=document, menu=d.createElement("div"); menu.className="sendmenu";
    var ttl=d.createElement("div"); ttl.className="sm-title"; ttl.textContent="이 방송을 보낼 창"; menu.appendChild(ttl);
    var others=[]; for(var k in peers){ others.push({id:k, num:peers[k].num}); }
    others.sort(function(a,b){ return a.num-b.num; });
    others.forEach(function(pr){
      var b=d.createElement("button"); b.textContent="창 #"+pr.num+"으로 보내기";
      b.onclick=function(){ bcSend({t:"add", target:pr.id, src:s.raw}); removeSource(s.uid); closeSendMenu(); };
      menu.appendChild(b);
    });
    if(!others.length){ var none=d.createElement("div"); none.className="sm-none"; none.textContent="열려 있는 다른 창이 없어요"; menu.appendChild(none); }
    var nw=d.createElement("button"); nw.className="sm-new"; nw.textContent="\u2795 \uc0c8 \ucc3d\uc73c\ub85c \ubcf4\ub0b4\uae30";
    nw.onclick=function(){ popOutNew(s); removeSource(s.uid); closeSendMenu(); };
    menu.appendChild(nw);
    var parent=document.fullscreenElement||document.body;
    parent.appendChild(menu);
    var mw=menu.offsetWidth||190, mh=menu.offsetHeight||160;
    menu.style.left=Math.max(8, Math.min(x, window.innerWidth-mw-8))+"px";
    menu.style.top=Math.max(8, Math.min(y, window.innerHeight-mh-8))+"px";
    setTimeout(function(){ document.addEventListener("mousedown", _smOutside, true); }, 0);
  }
  function copyText(txt, btn){
    var label=btn?btn.textContent:null;
    function done(){ if(btn){ btn.textContent="복사됨!"; setTimeout(function(){ btn.textContent=label||"복사"; },1200); } }
    function fb(){ try{ var ta=document.createElement("textarea"); ta.value=txt; ta.style.position="fixed"; ta.style.opacity="0"; document.body.appendChild(ta); ta.focus(); ta.select(); document.execCommand("copy"); document.body.removeChild(ta); }catch(e){} done(); }
    if(navigator.clipboard && navigator.clipboard.writeText){ navigator.clipboard.writeText(txt).then(done, fb); } else { fb(); }
  }
  document.getElementById("add").onclick=function(){ addUrl(document.getElementById("url").value); };
  document.getElementById("url").addEventListener("keydown",function(e){ if(e.key==="Enter") addUrl(this.value); });
  document.querySelectorAll(".quick button").forEach(function(b){ b.onclick=function(){ addUrl(b.getAttribute("data-s")); }; });
  document.getElementById("clear").onclick=function(){
    Array.prototype.slice.call(board.querySelectorAll(".tile")).forEach(function(t){ if(t._hls){ try{t._hls.destroy();}catch(e){} } });
    sources=[]; currentMain=null; board.innerHTML=""; renderList(); syncButtons();
  };

  function ownerWin(){ return board.ownerDocument.defaultView; }
  function bringToFront(tile){ tile.style.zIndex=(++topZ); }
  var _lastAE=null;
  setInterval(function(){
    var ae=board.ownerDocument.activeElement;
    if(ae && ae.tagName==="IFRAME" && ae!==_lastAE){
      _lastAE=ae;
      var tl=ae.closest && ae.closest(".tile");
      if(tl) bringToFront(tl);
    }
  },250);

  // 보드 하단 컨트롤바(그리드/스포트라이트/종료) 보장 — 한 번만 생성
  function ensureTbar(){
    if(board.querySelector(".tbar")) return;
    var d=board.ownerDocument;
    var zone=d.createElement("div"); zone.className="tbar-zone"; board.appendChild(zone);
    var tb=d.createElement("div"); tb.className="tbar";
    addTbarBtn(tb,"그리드",arrangeGrid);
    addTbarBtn(tb,"스포트라이트",function(){ spotlight(currentMain); });
    addTbarBtn(tb,"전체화면 종료",exitViews);
    board.appendChild(tb);
  }
  function addTbarBtn(tb,label,fn){ var b=tb.ownerDocument.createElement("button"); b.textContent=label; b.onclick=fn; tb.appendChild(b); }

  // 유튜브: postMessage로 제어(원격 IFrame API 스크립트는 MV3에서 불가)
  function postYT(iframe, func, args){
    try{ iframe.contentWindow.postMessage(JSON.stringify({event:"command", func:func, args:args||[]}), "*"); }catch(e){}
  }
  function setupYoutube(s, iframe, tile){
    tile._yt=true; tile._ytPlaying=true;
    var d=board.ownerDocument;
    var ov=d.createElement("div"); ov.className="yt-click"; ov.title="클릭: 재생/일시정지";
    ov.onclick=function(e){ e.stopPropagation(); bringToFront(tile);
      tile._ytPlaying=!tile._ytPlaying;
      postYT(iframe, tile._ytPlaying?"playVideo":"pauseVideo");
    };
    tile.querySelector(".media").appendChild(ov);
    iframe.addEventListener("load", function(){
      setTimeout(function(){
        postYT(iframe,"setVolume",[parseInt(tile._vol?tile._vol.value:50,10)]);
        postYT(iframe, tile._muted?"mute":"unMute");
      }, 500);
    });
  }

  // 미디어(영상/iframe) 생성·교체 — 새로고침에도 사용
  function applyMedia(s, tile){
    tile._src=s;
    if(tile._hls){ try{tile._hls.destroy();}catch(e){} tile._hls=null; }
    var d=board.ownerDocument;
    var media=tile.querySelector(".media");
    media.innerHTML="";
    var el, isVideoEl=false;
    if(s.type==="chzzk" || s.type==="video" || s.type==="soop" || s.type==="twitch"){
      isVideoEl=true;
      el=d.createElement("video"); el.autoplay=true; el.controls=false; el.playsInline=true;
      if(s.type==="chzzk"){ loadChzzk(s, el, tile); }
      else if(s.type==="soop"){ loadSoopHls(s, el, tile); }
      else if(s.type==="twitch"){ loadTwitchHls(s, el, tile); }
      else if(/\.m3u8(\?|$)/.test(s.raw) && hasHls){ var h=new window.Hls(); h.loadSource(s.raw); h.attachMedia(el); tile._hls=h; }
      else { el.src=s.raw; }
    } else {
      el=d.createElement("iframe");
      el.allow="autoplay; encrypted-media; picture-in-picture; fullscreen";
      el.referrerPolicy="strict-origin-when-cross-origin";
      el.src=embedUrl(s);
    }
    media.appendChild(el);
    tile._el=el;
    if(s.type==="youtube"){ setupYoutube(s, el, tile); }
    if(tile._vol){
      if(isVideoEl){
        tile._vol.disabled=false;
        el.volume=tile._vol.value/100; el.muted=tile._muted||false;
        tile._vol.oninput=function(){ var v=this.value/100; tile._el.volume=v; tile._el.muted=(v===0); tile._muted=(v===0); if(tile._mute) tile._mute.textContent=(v===0)?"🔇":"🔊"; rememberVolume(tile); };
        if(tile._mute){ tile._mute.disabled=false; tile._mute.title="음소거"; tile._mute.textContent=tile._muted?"🔇":"🔊"; }
      } else if(s.type==="youtube"){
        tile._vol.disabled=false;
        tile._vol.oninput=function(){ var vv=parseInt(this.value,10); postYT(tile._el,"setVolume",[vv]); postYT(tile._el, vv===0?"mute":"unMute"); tile._muted=(vv===0); if(tile._mute) tile._mute.textContent=(vv===0)?"🔇":"🔊"; rememberVolume(tile); };
        if(tile._mute){ tile._mute.disabled=false; tile._mute.title="음소거"; tile._mute.textContent=tile._muted?"🔇":"🔊"; }
      } else {
        tile._vol.disabled=true; tile._vol.oninput=null; tile._vol.title="임베드 영상은 플레이어 내부 볼륨을 사용하세요";
        if(tile._mute){ tile._mute.disabled=true; tile._mute.title="임베드 영상은 플레이어 내부 볼륨을 사용하세요"; }
      }
    }
  }

  function toggleMute(tile){
    if(!tile._vol || tile._vol.disabled) return;
    var el=tile._el;
    if(tile._muted){
      tile._muted=false;
      var v=(tile._premute!=null)?tile._premute:50;
      tile._vol.value=v;
      if(tile._yt){ postYT(el,"unMute"); postYT(el,"setVolume",[parseInt(v,10)]); }
      else if(el){ el.muted=false; el.volume=v/100; }
      if(tile._mute) tile._mute.textContent="🔊";
    } else {
      tile._muted=true;
      tile._premute=tile._vol.value;
      tile._vol.value=0;
      if(tile._yt){ postYT(el,"mute"); }
      else if(el){ el.muted=true; }
      if(tile._mute) tile._mute.textContent="🔇";
    }
    rememberVolume(tile);
  }

  function makeTile(s){
    var d=board.ownerDocument;
    var tile=d.createElement("div"); tile.className="tile"; tile.dataset.uid=s.uid;
    var media=d.createElement("div"); media.className="media"; tile.appendChild(media);

    var bar=d.createElement("div"); bar.className="bar";
    var t=d.createElement("span"); t.className="t"; t.textContent=s.label; tile._title=t;
    var vol=d.createElement("input"); vol.type="range"; vol.min=0; vol.max=100; vol.value=initialVolume(s); vol.title="볼륨"; tile._vol=vol;
    var mute=d.createElement("button"); mute.textContent="🔊"; mute.title="음소거"; tile._mute=mute;
    mute.onclick=function(e){ e.stopPropagation(); toggleMute(tile); };
    var rel=d.createElement("button"); rel.textContent="↻"; rel.title="이 방송 새로고침";
    rel.onclick=function(e){ e.stopPropagation(); applyMedia(s, tile); };
    var big=d.createElement("button"); big.textContent="크게";
    big.onclick=function(e){ e.stopPropagation(); bringToFront(tile); spotlight(s.uid); };
    var out=d.createElement("button"); out.textContent="⤴"; out.title="다른 창으로 보내기";
    out.onclick=function(e){ e.stopPropagation(); showSendMenu(s, e.clientX, e.clientY); };
    var cls=d.createElement("button"); cls.textContent="✕"; cls.title="이 방송 닫기";
    cls.onclick=function(e){ e.stopPropagation(); removeSource(s.uid); };
    bar.append(t,vol,mute,rel,big,out,cls);
    tile.appendChild(bar);

    ["br","bl","tr","tl"].forEach(function(cn){
      var rh=d.createElement("div"); rh.className="rh "+cn; tile.appendChild(rh);
      enableResize(tile,rh,cn);
    });
    tile.addEventListener("pointerdown",function(){ bringToFront(tile); });
    enableDrag(tile,bar);
    applyMedia(s, tile);
    return tile;
  }

  function tiles(){ return Array.prototype.slice.call(board.querySelectorAll(".tile")); }
  function place(el,x,y,w,h){ el.style.left=Math.round(x)+"px"; el.style.top=Math.round(y)+"px"; el.style.width=Math.round(Math.max(140,w))+"px"; el.style.height=Math.round(Math.max(90,h))+"px"; }
  var lastW=0,lastH=0;
  function syncSize(){ var w=board.clientWidth,h=board.clientHeight; if(w) lastW=w; if(h) lastH=h; }
  function rescale(){
    var W=board.clientWidth,H=board.clientHeight;
    if(lastW>0&&lastH>0&&W>0&&H>0&&(W!==lastW||H!==lastH)){
      var sx=W/lastW, sy=H/lastH;
      tiles().forEach(function(tl){ place(tl,tl.offsetLeft*sx,tl.offsetTop*sy,tl.offsetWidth*sx,tl.offsetHeight*sy); });
    }
    lastW=W; lastH=H;
  }

  function arrangeGrid(){
    var ts=tiles(),n=ts.length; if(!n) return;
    var W=board.clientWidth,H=board.clientHeight,g=6;
    var cols=Math.ceil(Math.sqrt(n)),rows=Math.ceil(n/cols);
    var w=(W-g*(cols+1))/cols,h=(H-g*(rows+1))/rows;
    ts.forEach(function(tl,i){ var r=Math.floor(i/cols),c=i%cols; tl.classList.remove("main"); place(tl,g+c*(w+g),g+r*(h+g),w,h); });
    syncSize();
  }
  function spotlight(mainUid){
    var ts=tiles(),n=ts.length; if(!n) return;
    var main=ts.filter(function(t){ return t.dataset.uid===String(mainUid); })[0] || ts[0];
    currentMain=main.dataset.uid;
    var W=board.clientWidth,H=board.clientHeight,g=6;
    var sideW=Math.max(170,Math.min(280,W*0.24));
    var others=ts.filter(function(t){ return t!==main; });
    var bigW=others.length?(W-sideW-g*3):(W-g*2);
    main.classList.add("main"); place(main,g,g,bigW,H-g*2);
    var sh=others.length?(H-g*(others.length+1))/others.length:0;
    others.forEach(function(tl,i){ tl.classList.remove("main"); place(tl,g*2+bigW,g+i*(sh+g),sideW,sh); });
    syncSize();
  }

  function enableDrag(tile,handle){
    handle.addEventListener("pointerdown",function(e){
      if(e.target.tagName==="INPUT"||e.target.tagName==="BUTTON") return;
      e.preventDefault();
      var win=ownerWin();
      var sx=e.clientX,sy=e.clientY,ox=tile.offsetLeft,oy=tile.offsetTop;
      bringToFront(tile);
      board.classList.add("mp-dragging");
      function mv(ev){ place(tile,ox+(ev.clientX-sx),oy+(ev.clientY-sy),tile.offsetWidth,tile.offsetHeight); }
      function up(){ board.classList.remove("mp-dragging"); win.removeEventListener("pointermove",mv); win.removeEventListener("pointerup",up); }
      win.addEventListener("pointermove",mv); win.addEventListener("pointerup",up);
    });
  }
  function enableResize(tile,handle,corner){
    var left=corner.indexOf("l")>=0, top=corner.indexOf("t")>=0;
    handle.addEventListener("pointerdown",function(e){
      e.preventDefault(); e.stopPropagation();
      bringToFront(tile);
      var win=ownerWin();
      var sx=e.clientX,sy=e.clientY,ox=tile.offsetLeft,oy=tile.offsetTop,ow=tile.offsetWidth,oh=tile.offsetHeight;
      board.classList.add("mp-dragging");
      function mv(ev){
        var dx=ev.clientX-sx, dy=ev.clientY-sy;
        var w=left?(ow-dx):(ow+dx), h=top?(oh-dy):(oh+dy), x=ox, y=oy;
        if(w<140) w=140; if(h<90) h=90;
        if(left) x=ox+(ow-w); if(top) y=oy+(oh-h);
        place(tile,x,y,w,h);
      }
      function up(){ board.classList.remove("mp-dragging"); win.removeEventListener("pointermove",mv); win.removeEventListener("pointerup",up); }
      win.addEventListener("pointermove",mv); win.addEventListener("pointerup",up);
    });
  }

  function exitViews(){
    if(board.ownerDocument.fullscreenElement) board.ownerDocument.exitFullscreen();
    if(pipWin&&!pipWin.closed) pipWin.close();
  }
  document.getElementById("fs").onclick=async function(){
    if(pipWin&&!pipWin.closed) pipWin.close();
    try{ await board.requestFullscreen(); }
    catch(e){ alert("전체화면 진입에 실패했어요."); }
  };
  document.addEventListener("fullscreenchange",function(){ setTimeout(rescale,120); });

  document.getElementById("pip").onclick=async function(){
    if(pipWin&&!pipWin.closed){ pipWin.close(); return; }
    if(!("documentPictureInPicture" in window)){ alert("이 브라우저는 Document PiP를 지원하지 않아요(Chrome/Edge 116+)."); return; }
    if(document.fullscreenElement) await document.exitFullscreen();
    var sw=Math.round((screen.availWidth||1280)*0.8), sh=Math.round((screen.availHeight||720)*0.8);
    pipWin=await documentPictureInPicture.requestWindow({width:sw,height:sh});
    copyStylesTo(pipWin.document);
    pipWin.document.documentElement.style.height="100%";
    pipWin.document.body.style.margin="0"; pipWin.document.body.style.height="100vh"; pipWin.document.body.style.background="#0b0d11";
    board.replaceWith(boardAnchor);
    pipWin.document.body.appendChild(board);
    board.style.width="100%"; board.style.height="100vh";
    setTimeout(rescale,120);
    pipWin.addEventListener("resize",function(){ rescale(); });
    pipWin.addEventListener("pagehide",function(){
      boardAnchor.replaceWith(board); board.style.width=""; board.style.height=""; pipWin=null; setTimeout(rescale,120);
    });
  };

  var _nw=document.getElementById("newwin");
  if(_nw) _nw.onclick=function(){ window.open(gridBase(), "_blank", "popup=yes,width=1280,height=760"); };
  document.getElementById("grid").onclick=arrangeGrid;
  document.getElementById("spot").onclick=function(){ spotlight(currentMain); };
  window.addEventListener("resize",function(){ rescale(); });

  (function bindSettings(){
    var dv=document.getElementById("setDefaultVol"), rm=document.getElementById("setRemember"), cv=document.getElementById("setClearVol");
    if(dv){ dv.value=settings.defaultVolume; dv.onchange=function(){ var v=Math.max(0,Math.min(100,parseInt(this.value,10)||0)); settings.defaultVolume=v; this.value=v; saveSettings(); }; }
    if(rm){ rm.checked=settings.rememberPerChannel; rm.onchange=function(){ settings.rememberPerChannel=this.checked; saveSettings(); }; }
    if(cv){ cv.onclick=function(){ try{ localStorage.removeItem(VOL_KEY); }catch(e){} cv.textContent="초기화됨 ✓"; setTimeout(function(){ cv.textContent="기억된 음량 모두 초기화"; },1500); }; }
  })();
  renderList(); syncButtons();
  try{ var _p=new URLSearchParams(location.search); var _src=_p.get("src"); if(_src) addUrl(_src,true); }catch(e){}
  window.addEventListener("message", function(e){ var m=e.data; if(m && m.type==="MULTIPIP_ADD" && m.src) addUrl(m.src,true); });
  try{
    if(window.chrome && chrome.runtime && chrome.runtime.onMessage){
      chrome.runtime.onMessage.addListener(function(m){ if(m && m.type==="MULTIPIP_ADD" && m.src) addUrl(m.src,true); });
    }
  }catch(e){}
})();
