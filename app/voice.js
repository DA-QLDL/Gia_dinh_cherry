// Voice-assisted transaction entry. Speech is processed by the browser and never saved automatically.
export function attachVoiceInput({onResult,onStatus}={}){
 const button=document.getElementById("voiceEntry");
 if(!button)return;
 const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;
 if(!Speech){
  button.disabled=true;
  button.title="Trình duyệt này chưa hỗ trợ nhập giọng nói. Hãy thử Chrome.";
  button.textContent="🎙️ Trình duyệt chưa hỗ trợ";
  return;
 }
 const recognition=new Speech();
 recognition.lang="vi-VN";
 recognition.interimResults=false;
 recognition.continuous=false;
 recognition.maxAlternatives=1;
 let listening=false;
 const status=s=>{if(onStatus)onStatus(s);else button.textContent=s};
 button.addEventListener("click",()=>{
  if(listening){recognition.stop();return;}
  try{recognition.start();}catch(e){status("Chưa bật được micro. Thử lại nhé.");}
 });
 recognition.onstart=()=>{listening=true;button.textContent="🔴 Đang nghe… nhấn để dừng";};
 recognition.onend=()=>{listening=false;button.textContent="🎙️ Nhập bằng giọng nói";};
 recognition.onerror=e=>{
  listening=false;
  const messages={"not-allowed":"Bạn chưa cấp quyền micro cho trình duyệt.","no-speech":"Chưa nghe rõ. Bạn thử nói lại nhé.",network:"Kết nối mạng không ổn định."};
  status(messages[e.error]||"Không nhận được giọng nói. Thử lại nhé.");
 };
 recognition.onresult=e=>{
  const transcript=String(e.results?.[0]?.[0]?.transcript||"").trim();
  if(transcript&&onResult)onResult(transcript);
 };
}
export function parseSpokenTransaction(transcript){
 const text=String(transcript||"").toLocaleLowerCase("vi").normalize("NFC").trim();
 const kind=/\b(thu|nhận|được|lương|tiền vào)\b/.test(text)?"income":
  /\b(chi|mua|trả|thanh toán|tiền ra|đã tiêu)\b/.test(text)?"expense":null;
 const compact=text.replace(/(\d[\d.,]*)\s*(triệu|tr|nghìn|ngàn|k|đồng|vnd)?/g,(m,n,u)=>{
  const raw=Number(n.replace(/[.,]/g,""));
  const mult=/triệu|tr/.test(u||"")?1e6:/nghìn|ngàn|k/.test(u||"")?1e3:1;
  return " "+String(raw*mult)+" ";
 });
 const matches=compact.match(/(?:^|\s)(\d{1,12})(?=\s|$)/g)||[];
 const amount=matches.map(x=>Number(x.trim())).find(n=>Number.isSafeInteger(n)&&n>0)||null;
 return {kind,amount,note:transcript};
}
