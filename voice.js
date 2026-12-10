function voiceAmount(text){
  var explicit=text.match(/(?:-?\d[\d,.]*|[零〇一二兩三四五六七八九十百千萬]+)\s*(?=元|塊)/g);
  var tokens=explicit||text.match(/-?\d[\d,.]*|[零〇一二兩三四五六七八九十百千萬]+/g);
  if(!tokens||tokens.length!==1)return '';
  var word=tokens[0].trim();
  if(/^\d+$|^\d{1,3}(,\d{3})+$/.test(word))return Number(word.replace(/,/g,''));
  if(!/^[零〇一二兩三四五六七八九十百千萬]+$/.test(word))return '';
  var digits='零一二三四五六七八九',units={十:10,百:100,千:1000};
  word=word.replace(/兩/g,'二').replace(/〇/g,'零');
  if(!/[十百千萬]/.test(word))return Number(Array.from(word,function(ch){return digits.indexOf(ch)}).join(''));
  var total=0,section=0,digit=0;
  for(var ch of word){
    if(ch==='萬'){total+=(section+digit||1)*10000;section=0;digit=0}
    else if(units[ch]){section+=(digit||1)*units[ch];digit=0}
    else digit=digits.indexOf(ch);
  }
  return total+section+digit;
}

function parseVoiceEntry(text,categories,subcategories,payments,sources){
  var clean=function(value){return value.normalize('NFKC').toLowerCase().replace(/\s+/g,'')};
  var remaining=clean(text);
  function pick(names){
    var matches=names.slice().sort(function(a,b){return clean(b).length-clean(a).length});
    var chosen='';
    matches.forEach(function(name){
      var term=clean(name);
      if(term&&remaining.includes(term)){
        if(!chosen)chosen=name;
        remaining=remaining.replaceAll(term,' ');
      }
    });
    return chosen;
  }
  var payment=pick(payments),source=pick(sources);
  var category=categories.indexOf(pick(categories)),sub='';
  if(category>=0)sub=pick(subcategories[category]);
  else{
    sub=pick(Array.from(new Set(subcategories.flat())));
    var matches=subcategories.map(function(names,i){return names.includes(sub)?i:-1}).filter(function(i){return i>=0});
    if(matches.length===1)category=matches[0];
    else sub='';
  }
  return {amount:voiceAmount(remaining),category:category,sub:sub,payment:payment,source:source};
}

(function(){
  var dialog=$('voice-dialog'),raw=$('voice-text'),amount=$('voice-amount'),category=$('voice-category');
  var sub=$('voice-sub'),payment=$('voice-payment'),source=$('voice-source'),status=$('voice-status'),mic=$('voice-mic');
  var Recognition=window.SpeechRecognition||window.webkitSpeechRecognition,recognition=null;

  function names(key){return optionsFor(key).filter(function(row){return !row.hidden}).map(function(row){return row.name})}
  function fill(select,values,placeholder){
    var blank=mk('option','',placeholder);blank.value='';
    select.replaceChildren(blank);
    values.forEach(function(value){
      var option=mk('option','',value);option.value=value;select.appendChild(option);
    });
  }
  function fillSub(){
    fill(sub,category.value===''?[]:names(String(category.selectedIndex-1)),'選填');
  }
  function parse(){
    var result=parseVoiceEntry(raw.value,CATS.map(function(c){return c[0]}),CATS.map(function(_,i){return names(String(i))}),names('p'),names('f'));
    amount.value=result.amount>0&&result.amount<=9999999?result.amount:'';
    category.selectedIndex=result.category+1;
    fillSub();sub.value=result.sub;payment.value=result.payment;source.value=result.source;
    status.textContent='請確認金額和分類，其他欄位可稍後補填。';
  }
  $('voice-open').onclick=function(){
    raw.value='';amount.value='';status.textContent='';
    fill(category,CATS.map(function(c){return c[0]}),'請選分類');fillSub();
    fill(payment,names('p'),'選填');fill(source,names('f'),'選填');
    $('voice-date').textContent='記帳日期 '+ymd(new Date(recTime()));
    dialog.showModal();
    if(!Recognition)status.textContent='此瀏覽器無法直接辨識語音，可用手機鍵盤的麥克風輸入。';
  };
  $('voice-close').onclick=function(){dialog.close()};
  $('voice-parse').onclick=parse;
  raw.onkeydown=function(e){
    if(e.key==='Enter'&&!e.isComposing){e.preventDefault();parse()}
  };
  category.onchange=fillSub;
  mic.hidden=!Recognition;
  mic.onclick=function(){
    if(recognition)return;
    var session=new Recognition();
    recognition=session;mic.disabled=true;
    session.lang='zh-TW';
    session.onresult=function(e){
      if(recognition!==session||!dialog.open)return;
      raw.value=e.results[0][0].transcript;parse();
    };
    session.onerror=function(){
      if(dialog.open)status.textContent='語音辨識未完成，可以再試一次或用鍵盤麥克風。';
    };
    session.onend=function(){
      if(recognition===session){recognition=null;mic.disabled=false}
    };
    try{session.start();status.textContent='正在聽，請說一句。'}
    catch(e){recognition=null;mic.disabled=false;status.textContent='無法開啟麥克風。'}
  };
  dialog.onclose=function(){
    if(recognition){var session=recognition;recognition=null;mic.disabled=false;session.abort()}
  };
  $('voice-form').onsubmit=function(e){
    e.preventDefault();
    var value=Number(amount.value),c=category.selectedIndex-1;
    if(!Number.isInteger(value)||value<1||value>9999999||c<0)return;
    var id=Date.now();
    while(recOf(id))id++;
    recs.push({id:id,a:value,c:c,t:recTime(),s:sub.value||null,p:payment.value||null,f:source.value||null,n:''});
    if(!save()){recs.pop();status.textContent='儲存失敗，請再試一次。';return}
    clearTimeout(baseTimer);calm=false;buf='';fresh=false;
    dialog.close();showAmt();render();showDet(id);
    face('happy','語音記帳已儲存');
    baseTimer=setTimeout(settle,2000);
  };
})();
