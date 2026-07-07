// SOOP 임베드 안에서 뜨는 "고화질 직접연결 차단" 안내를 자동으로 닫는다.
// (확장 페이지에선 로컬 고화질 연결이 막혀 매번 안내가 뜨므로, '닫기'를 자동 클릭)
(function(){
  function tryClose(){
    var body=document.body; if(!body) return;
    var txt=body.innerText||"";
    if(txt.indexOf("고화질")<0 && txt.indexOf("권한")<0) return;
    var els=document.querySelectorAll("button,a,span,div");
    for(var i=0;i<els.length;i++){
      var t=(els[i].textContent||"").trim();
      if(t==="닫기"||t==="확인"){ try{ els[i].click(); }catch(e){} return; }
    }
  }
  setInterval(tryClose, 1000);
})();
