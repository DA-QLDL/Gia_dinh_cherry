import {deviceStatus,enablePush,disablePush,testPush} from "./push.js";
import {attachVoiceInput,parseSpokenTransaction} from "./voice.js";
import {readReceipt} from "./receipt.js";
import {icon as I} from './icons.js';
import {makeXlsx} from './excel.js';
const $=id=>document.getElementById(id);
const root=$("app");
const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const money=n=>new Intl.NumberFormat("vi-VN",{style:"currency",currency:"VND",maximumFractionDigits:0}).format(Number(n)||0);
const today=()=>new Date().toLocaleDateString("sv-SE",{timeZone:"Asia/Ho_Chi_Minh"});
const sum=(items,k,includeTransfers=false)=>items.reduce((s,item)=>s+(!includeTransfers&&item.transfer_group_id?0:!k||item.kind===k?Number(item.amount):0),0);
const brand=()=>'<div class="brand"><img src="/app/logo.svg" alt=""><span>Gia Đình <em>Cherry</em></span></div>';
const btn=(label,icon,id,cls="primary")=>`<button class="${cls}" id="${id}">${I(icon,19)}${label}</button>`;
const field=(label,html)=>`<label class="field">${label}${html}</label>`;
const empty=s=>`<div class="empty">${esc(s)}</div>`;
const notice='<div id="notice" role="status"></div>';
function msg(t,err=false){const n=$("notice");if(n){n.textContent=t;n.className=err?"notice error":"notice"}}
const nav=[
 ["overview","Trang chủ","House","green",""],
 ["transactions","Giao dịch","ArrowLeftRight","green","Thu / Chi"],
 ["wallets","Ví tiền","Wallet","pink","Quản lý số dư"],
 ["budgets","Ngân sách","PieChart","orange","Kế hoạch chi tiêu"],
 ["reports","Báo cáo","ChartColumnBig","blue","Thống kê, biểu đồ"],
 ["family","Khác","Menu","green",""],
 ["members","Thành viên","UsersRound","blue","Quản lý gia đình"],
 ["settings","Cài đặt","Settings","pink","Gia đình và ứng dụng"],
 ["debts","Công nợ","HandCoins","orange","Khoản phải thu và phải trả"],
 ["installments","Trả góp","CreditCard","violet","Theo dõi các kỳ thanh toán"],
 ["bills","Hóa đơn định kỳ","CalendarDays","blue","Lịch thanh toán và nhắc hạn"],
 ["savings","Quỹ tiết kiệm","PiggyBank","green","Mục tiêu và tích lũy"], ["assets","Tài sản","Building2","blue","Theo dõi tài sản gia đình"], ["calendar","Lịch gia đình","CalendarHeart","violet","Sự kiện và nhắc việc"], ["activity","Nhật ký hoạt động","History","blue","Lịch sử thao tác trong gia đình"]
];
const glyph=(i,color)=>`<span class="glyph ${color}">${I(i,23)}</span>`;
const categories=[
 [/cherry/,"Heart","pink"],[/trả góp/,"CreditCard","violet"],[/ăn|thực phẩm|đi chợ|nhà hàng/,"Utensils","orange"],[/xăng/,"Fuel","pink"],[/đi lại|xe|giao thông/,"CarFront","blue"],
 [/học|giáo dục/,"GraduationCap","violet"],[/sức khỏe|y tế|thuốc/,"HeartPulse","pink"],[/nước/,"Droplet","blue"],
 [/điện/,"Lightbulb","orange"],[/nhà|sinh hoạt/,"House","green"],[/lương|thu nhập/,"Banknote","green"],
 [/mua sắm|quần áo/,"ShoppingBag","pink"],[/quà/,"Gift","violet"]
];
const categoryIcon=(name,income=false)=>glyph(...(categories.find(c=>c[0].test(name.toLowerCase()))?.slice(1)??(income?["Banknote","green"]:["Tags","blue"])));
const sumCard=(val,type,label)=>`<div class="sum ${type}">${glyph(type==="green"?"ArrowDown":"ArrowUp",type)}<div><small>${label}</small><strong>${money(val)}</strong></div></div>`;
const sums=(a,b,period="")=>`<div class="sums">${sumCard(a,"green",period?"Thu "+period:"Tổng thu")}${sumCard(b,"pink",period?"Chi "+period:"Tổng chi")}</div>`;
const periodText=key=>"Tháng "+key.slice(5,7)+"/"+key.slice(0,4);
const colors=["#4c9c36","#f7b532","#ee537a","#399fdc","#9470d4","#25b8a5"];
function breakdown(items,small=false){
 const groups=new Map();
 items.filter(t=>t.kind==="expense"&&!t.transfer_group_id).forEach(t=>{const key=catName(t.category_id);groups.set(key,(groups.get(key)||0)+Number(t.amount))});
 let rows=[...groups].sort((a,b)=>b[1]-a[1]);
 if(small&&rows.length>5)rows=[...rows.slice(0,4),["Còn lại",rows.slice(4).reduce((s,r)=>s+r[1],0)]];
 const total=sum(items,"expense");
 if(!total)return empty("Chưa có khoản chi trong kỳ này.");
 let current=0;
 const stops=rows.map((r,i)=>{const start=current;current+=100*r[1]/total;return colors[i%colors.length]+" "+start+"% "+current+"%"}).join(",");
 return `<div class="breakdown"><div class="ring" style="background:conic-gradient(${stops})"><div><small>Tổng chi</small><b>${money(total)}</b></div></div>
 <div class="legend">${rows.map(([key,v],i)=>`<div><i style="background:${colors[i%colors.length]}"></i><span>${esc(key)}</span>${small?"":"<b>"+money(v)+"</b>"}<strong>${Math.round(v/total*100)}%</strong></div>`).join("")}</div></div>`;
}
let db,session=null,family=null,members=[],wallets=[],cats=[],tx=[],budgets=[],debts=[],debtPayments=[],installments=[],installmentPayments=[],bills=[],billPayments=[],goals=[],goalEntries=[],assets=[],events=[],notifications=[],tab="overview",scope="family",month=today().slice(0,7),busy=false,hidden=false,period="month",authScreen="intro";
let realtimeChannel=null,realtimeFamilyId=null,realtimeTimer=null,realtimeQueued=false,realtimePoll=null,fundBalanceYear=null;

const catName=id=>cats.find(c=>c.id===id)?.name||"Khác";
const visibleWallets=()=>wallets.filter(w=>w.scope===scope&&(scope==="family"||w.owner_user_id===session.user.id));
const visibleTx=()=>tx.filter(t=>t.scope===scope&&(scope==="family"||t.user_id===session.user.id));
const paymentsFor=id=>debtPayments.filter(p=>p.debt_id===id).sort((a,b)=>b.paid_on.localeCompare(a.paid_on)||b.created_at.localeCompare(a.created_at));
const currentBudgets=()=>budgets.filter(b=>b.scope===scope&&b.month===month+"-01"&&(scope==="family"||b.user_id===session.user.id));
const owner=()=>family.owner_id===session.user.id;
const myRole=()=>members.find(m=>m.user_id===session.user.id)?.role||"member";
const canWrite=()=>myRole()!=="viewer";
const roleLabel=r=>({owner:"Chủ gia đình",admin:"Quản trị viên",member:"Thành viên",viewer:"Chỉ xem"}[r]||"Thành viên");
const displayName=()=>session.user.user_metadata?.display_name||session.user.email?.split("@")[0]||"Bạn";
const titleFor=t=>nav.find(n=>n[0]===t)?.[1];
const names={family:"Tất cả chức năng",settings:"Cài đặt gia đình",members:"Thành viên gia đình",debts:"Công nợ",installments:"Trả góp",bills:"Hóa đơn định kỳ",savings:"Quỹ tiết kiệm",assets:"Tài sản gia đình",calendar:"Lịch gia đình",activity:"Nhật ký hoạt động"};
const go=t=>{
 if(t===tab){appView();window.scrollTo(0,0);return}
 tab=t;
 if(session&&window.history?.pushState)window.history.pushState({cherryApp:true,tab:t},"","#"+encodeURIComponent(t));
 appView();window.scrollTo(0,0);
};
const creatorName=id=>members.find(m=>m.user_id===id)?.display_name||"Không xác định";
const performerName=t=>members.find(m=>m.user_id===(t.performed_by_user_id||t.created_by))?.display_name||"Không xác định";
const txRow=t=>`<div class="tx ${t.kind==="income"?"tx-income":"tx-expense"}">${categoryIcon(t.transfer_group_id?"Chuyển tiền":catName(t.category_id),t.kind==="income")}<div class="txmeta"><b>${esc(t.note||catName(t.category_id))}</b><small>${esc(t.transfer_group_id?"Chuyển tiền nội bộ":catName(t.category_id))} · ${esc(t.occurred_on?.split("-").reverse().join("/"))}</small><small class="txCreator"><b class="${t.kind==="income"?"income":"expense"}">${t.kind==="income"?"Người thu:":"Người chi:"}</b> ${esc(performerName(t))}</small><small class="txCreator">Người ghi nhận: ${esc(creatorName(t.created_by))}</small></div>${!t.transfer_group_id&&(owner()||t.created_by===session.user.id)?`<button type="button" class="txAmountLink ${t.kind==="income"?"positive":"negative"}" data-transaction-menu="${esc(t.id)}" aria-label="Quản lý giao dịch ${esc(t.note||catName(t.category_id))}">${t.kind==="income"?"+":"−"}${money(t.amount)}</button>`:`<strong class="${t.kind==="income"?"positive":"negative"}">${t.kind==="income"?"+":"−"}${money(t.amount)}</strong>`}</div>`;
async function run(id,action){
 const button=$(id);if(button?.disabled)return;
 if(button)button.disabled=true;
 msg("Đang xử lý…");
 try{await action();if($("notice")?.textContent==="Đang xử lý…")msg("Thao tác đã hoàn tất thành công.")}catch(e){msg(e.message||"Không thể kết nối. Vui lòng thử lại.",true)}
 finally{if(button)button.disabled=false}
}
async function check(request){const {data,error}=await request;if(error)throw error;return data}
export async function start(client){
 db=client;
 if(!window.__cherryHistoryBound){
  window.__cherryHistoryBound=true;
  if(window.history?.replaceState)window.history.replaceState({cherryApp:true,tab:"overview"},"",window.location.pathname+window.location.search);
  // Add a protected Home entry immediately and whenever Back returns to Home.
  if(window.history?.pushState)window.history.pushState({cherryApp:true,tab:"overview",homeGuard:true},"",window.location.pathname+window.location.search+"#home");
  window.addEventListener("popstate",e=>{
   if(!session)return;
   const next=e.state?.cherryApp&&e.state.tab?e.state.tab:"overview";
   tab=next;appView();window.scrollTo(0,0);
   if(next==="overview"&&window.history?.pushState){
    window.history.pushState({cherryApp:true,tab:"overview",homeGuard:true},"",window.location.pathname+window.location.search+"#home");
   }
  });
 }
 document.addEventListener("close",e=>{if(e.target?.id==="modal"&&realtimeQueued)scheduleLiveRefresh(100)},true);
 if(realtimePoll)clearInterval(realtimePoll);
 realtimePoll=setInterval(()=>{if(!document.hidden&&navigator.onLine)scheduleLiveRefresh(0)},15000);
 window.addEventListener("online",()=>scheduleLiveRefresh(0));
 document.addEventListener("visibilitychange",()=>{if(!document.hidden)scheduleLiveRefresh(0)});
 root.addEventListener("click",e=>{
  const link=e.target.closest?.("[data-transaction-menu],[data-installment-menu],[data-finance-menu]");if(!link)return;
  if(link.hasAttribute("data-transaction-menu")){const item=visibleTx().find(t=>String(t.id)===link.dataset.transactionMenu);if(item)openModal("transactionActions",item)}
  else if(link.hasAttribute("data-installment-menu")){const item=installments.find(p=>String(p.id)===link.dataset.installmentMenu);if(item)openModal("installmentActions",item)}
  else{const type=link.dataset.financeMenu,id=link.dataset.financeId,source={debt:debts,bill:bills,goal:goals,asset:assets}[type]||[];const item=source.find(x=>String(x.id)===id);if(item)openModal(type+"Actions",item)}
 });
 if(typeof navigator!=="undefined")navigator.serviceWorker?.addEventListener("message",e=>{if(e.data?.type==="cherry-expense")openExpenseFromPush()});
 window.setInterval?.(refreshReminder,15000);
 document.addEventListener?.("visibilitychange",()=>{if(!document.hidden)refreshReminder()});
 window.addEventListener?.("storage",()=>refreshReminder());
 db.auth.onAuthStateChange((event,s)=>{
  if(event==="SIGNED_OUT"){stopRealtime();session=null;family=null;avatars=[];tx=[];wallets=[];budgets=[];debts=[];debtPayments=[];installments=[];installmentPayments=[];bills=[];billPayments=[];goals=[];goalEntries=[];assets=[];events=[];members=[];cats=[];scope="family";tab="overview";hidden=false;month=today().slice(0,7);period="month";authScreen="login";authView();window.scrollTo(0,0)}
  else if(event==="PASSWORD_RECOVERY"){session=s;authScreen="recover";authView()}
  else if(s&&event==="SIGNED_IN"&&session?.user.id!==s.user.id){session=s;setTimeout(load,0)}
 });
 const data=await check(db.auth.getSession());
 if(authScreen==="recover")return;
 session=data.session;
 if(session)await load();else authView();
}
// Load all pages so older entries count in balances and annual reports.
async function historyFor(familyId){
 const all=[],seen=new Set();
 for(;;){
  const page=await check(db.from("transactions").select("*").eq("family_id",familyId)
   .order("created_at",{ascending:false,nullsFirst:false}).order("occurred_on",{ascending:false}).order("id",{ascending:false}).range(all.length,all.length+499));
  if(!page.length)return all;
  for(const item of page){
   if(seen.has(item.id))throw Error("Dữ liệu vừa thay đổi. Vui lòng tải lại.");
   seen.add(item.id);all.push(item);
  }
 }
}

function scheduleLiveRefresh(delay=300){
 if(!session||!family)return;
 clearTimeout(realtimeTimer);
 realtimeTimer=setTimeout(()=>{
  if(busy||document.querySelector("dialog[open]")){realtimeQueued=true;return;}
  realtimeQueued=false;
  const y=window.scrollY;
  load().finally(()=>window.scrollTo(0,y));
 },delay);
}
function stopRealtime(){
 if(realtimeChannel){db.removeChannel(realtimeChannel);realtimeChannel=null;}
 realtimeFamilyId=null;clearTimeout(realtimeTimer);
}
function ensureRealtime(familyId){
 if(realtimeChannel&&realtimeFamilyId===familyId)return;
 stopRealtime();realtimeFamilyId=familyId;
 const channel=db.channel("family-sync:"+familyId);
 const tables=["transactions","budgets","wallets","categories","cherry_avatars","debts","family_members","family_invites","cherry_notifications","debt_payments","installment_plans","installment_payments","recurring_bills","recurring_bill_payments","savings_goals","savings_goal_entries","family_assets","family_events","activity_logs"];
 for(const table of tables){
  for(const event of ["INSERT","UPDATE"]){
   channel.on("postgres_changes",{event,schema:"public",table,filter:"family_id=eq."+familyId},()=>scheduleLiveRefresh(250));
  }
 }
 channel.on("postgres_changes",{event:"UPDATE",schema:"public",table:"families",filter:"id=eq."+familyId},()=>scheduleLiveRefresh(250));
 channel.subscribe(status=>{
  if(status==="CHANNEL_ERROR"||status==="TIMED_OUT"||status==="CLOSED"){
   console.warn("Family realtime connection:",status);
   setTimeout(()=>{if(session&&family?.id===familyId){realtimeFamilyId=null;ensureRealtime(familyId);}},3000);
  }
 });
 realtimeChannel=channel;
}
async function load(){
 if(busy||!session)return;
 busy=true;const user=session.user.id;
 try{
  const m=await check(db.from("family_members").select("*").eq("user_id",user).limit(1).maybeSingle());
  if(session?.user.id!==user)return;
  if(!m){family=null;setupView();return}
  const f=await check(db.from("families").select("*").eq("id",m.family_id).single());
  const results=await Promise.all([
   check(db.from("family_members").select("*").eq("family_id",f.id)),
   check(db.from("wallets").select("*").eq("family_id",f.id)),
   check(db.from("categories").select("*").or("is_default.eq.true,family_id.eq."+f.id)),
   historyFor(f.id),
   check(db.from("budgets").select("*").eq("family_id",f.id)),
    check(db.from("debts").select("*").eq("family_id",f.id)),
    check(db.from("debt_payments").select("*").eq("family_id",f.id)),
    check(db.from("installment_plans").select("*").eq("family_id",f.id)),
    check(db.from("installment_payments").select("*").eq("family_id",f.id)),
    check(db.from("recurring_bills").select("*").eq("family_id",f.id)),
    check(db.from("recurring_bill_payments").select("*").eq("family_id",f.id)),
    check(db.from("savings_goals").select("*").eq("family_id",f.id)),
    check(db.from("savings_goal_entries").select("*").eq("family_id",f.id)), check(db.from("family_assets").select("*").eq("family_id",f.id)),
   check(db.from("family_events").select("*").eq("family_id",f.id).order("event_date",{ascending:true})),
   check(db.from("cherry_avatars").select("kind,subject_id,photo").eq("family_id",f.id)).catch(()=>null),
   check(db.from("cherry_notifications").select("*").eq("family_id",f.id).eq("user_id",user).order("created_at",{ascending:false}).limit(100))
  ]);
  if(session?.user.id!==user)return;
  family=f;[members,wallets,cats,tx,budgets,debts,debtPayments,installments,installmentPayments,bills,billPayments,goals,goalEntries,assets,events,avatars,notifications]=results;
  ensureRealtime(f.id);
  appView();processPushLink();
  syncBillNotifications().catch(e=>console.warn("Không đồng bộ được nhắc hóa đơn:",e));
  syncEventNotifications().catch(e=>console.warn("Không đồng bộ được nhắc lịch:",e));
 }catch(e){
  if(session?.user.id!==user)return;
  const offline=typeof navigator!=="undefined"&&navigator.onLine===false||e instanceof TypeError&&/fetch|network|load failed/i.test(e.message||"");
  const errorText=offline?"Không có kết nối internet. Vui lòng kiểm tra mạng rồi thử lại.":e.message;
  root.innerHTML=`<main class="setup"><section class="box">${brand()}<h2>Không thể tải dữ liệu</h2><p>${esc(errorText)}</p>${btn("Thử lại","RefreshCw","retry")}${btn("Đăng xuất","LogOut","logout","plain")}</section></main>`;
  $("retry").onclick=load;$("logout").onclick=logout;
 }finally{
  busy=false;
  if(realtimeQueued&&!document.querySelector("dialog[open]"))scheduleLiveRefresh(150);
 }
}
function authView(){
 const intro=authScreen==="intro",signup=authScreen==="signup",forgot=authScreen==="forgot",recover=authScreen==="recover";
 const heading=signup?"Tạo tài khoản":forgot?"Quên mật khẩu":recover?"Đặt mật khẩu mới":"Đăng nhập";
 root.innerHTML=`<main class="auth ${intro?"intro":""}">
 <section class="welcome">${brand()}<div class="portrait"></div><h1>Quản lý chi tiêu gia đình</h1><p>Đơn giản, hiệu quả, gắn kết hơn</p>${btn("Bắt đầu","ArrowRight","begin")}</section>
 <section class="login"><div class="box">${brand()}<h2>${heading}</h2>
 <form id="authForm">${signup?field("Tên hiển thị",'<input id="authName" autocomplete="name" placeholder="Tên của bạn" required>'):""}
 ${recover?"":field("Email",'<div class="inputWrap">'+I("Mail",19)+'<input id="authEmail" type="email" autocomplete="email" placeholder="ban@email.com" required></div>')}
 ${forgot?"":field(recover?"Mật khẩu mới":"Mật khẩu",'<div class="inputWrap">'+I("LockKeyhole",19)+'<input id="authPassword" type="password" autocomplete="'+(signup||recover?"new-password":"current-password")+'" placeholder="Ít nhất 6 ký tự" minlength="6" required><button type="button" id="reveal" aria-label="Hiện mật khẩu">'+I("Eye",19)+'</button></div>')}
 ${!signup&&!forgot&&!recover?'<button type="button" class="link reset" id="forgot">Quên mật khẩu?</button>':""}
 ${btn(forgot?"Gửi liên kết đặt lại":signup?"Đăng ký":recover?"Lưu mật khẩu":"Đăng nhập","ArrowRight","authBtn")}${notice}</form>
 ${recover?"":'<div class="switch">'+(signup?"Đã có tài khoản?":forgot?"":"Chưa có tài khoản?")+' <button class="link" id="switch">'+(signup||forgot?"Đăng nhập":"Đăng ký ngay")+'</button></div>'}</div></section></main>`;
 const screen=s=>{const email=$("authEmail")?.value;authScreen=s;authView();if(email)$("authEmail").value=email;window.scrollTo(0,0)};
 $("begin").onclick=()=>screen("login");
 if($("switch"))$("switch").onclick=()=>screen(signup||forgot?"login":"signup");
 if($("forgot"))$("forgot").onclick=()=>screen("forgot");
 if($("reveal"))$("reveal").onclick=()=>{const p=$("authPassword"),show=p.type==="password";p.type=show?"text":"password";$("reveal").innerHTML=I(show?"EyeOff":"Eye",19);$("reveal").setAttribute("aria-label",show?"Ẩn mật khẩu":"Hiện mật khẩu")};
 $("authForm").onsubmit=e=>{e.preventDefault();run("authBtn",async()=>{
  const email=$("authEmail")?.value.trim(),password=$("authPassword")?.value;
  if(forgot){await check(db.auth.resetPasswordForEmail(email,{redirectTo:location.origin+"/"}));msg("Nếu email đã đăng ký, hãy mở thư để đặt lại mật khẩu.");return}
  if(recover){await check(db.auth.updateUser({password}));authScreen="login";await load();return}
  const data=await check(signup?db.auth.signUp({email,password,options:{data:{display_name:$("authName").value.trim()},emailRedirectTo:location.origin}}):db.auth.signInWithPassword({email,password}));
  if(data.session){session=data.session;await load()}else msg("Hãy mở email xác nhận để kích hoạt tài khoản.");
 })};
}
function setupView(){
 root.innerHTML=`<main class="setup"><div class="box">${brand()}<h2>Tham gia gia đình</h2>
 ${field("Tên gia đình",'<input id="familyName" placeholder="Ví dụ: Gia đình Cherry">')}
 ${btn("Tạo sổ gia đình","House","createFamily")}<div class="or">Hoặc dùng mã mời</div>
 ${field("Mã mời",'<input id="inviteCode" placeholder="Nhập mã từ người thân">')}
 ${btn("Tham gia gia đình","UsersRound","joinFamily","secondary")}${notice}${btn("Đăng xuất","LogOut","logout","plain")}</div></main>`;
 $("createFamily").onclick=()=>run("createFamily",async()=>{
  const name=$("familyName").value.trim();if(name.length<2)throw Error("Tên gia đình cần ít nhất 2 ký tự.");
  const id=session.user.id;
  const f=await check(db.from("families").insert({name,owner_id:id}).select().single());
  await check(db.from("family_members").insert({family_id:f.id,user_id:id,display_name:displayName(),role:"owner"}));
  await check(db.from("wallets").insert([{family_id:f.id,name:"Quỹ gia đình",scope:"family",created_by:id},{family_id:f.id,name:"Ví cá nhân",scope:"personal",owner_user_id:id,created_by:id}]));
  await load();
 });
 $("joinFamily").onclick=()=>run("joinFamily",async()=>{
  const invite_token=$("inviteCode").value.trim().toUpperCase();
  if(!invite_token)throw Error("Vui lòng nhập mã mời.");
  await check(db.rpc("accept_family_invite",{invite_token,member_display_name:displayName()}));await load();
 });
 $("logout").onclick=logout;
}
const navButton=([key,label,icon])=>`<button class="nav ${tab===key||key==="family"&&names[tab]?"active":""}" data-tab="${key}">${I(icon)}${label}</button>`;
const quick=([key,label,icon,col,hint],details=false)=>`<button data-tab="${key}" class="quick">${glyph(icon,col)}<b>${label}</b>${details?"<small>"+hint+"</small>":""}</button>`;
const panel=(title,body,link="")=>`<section class="panel"><div class="bar"><h3>${title}</h3>${link?`<button class="link" data-tab="${link}">Xem tất cả ${I("ChevronRight",15)}</button>`:""}</div>${body}</section>`;
let avatars=[];
const validPhoto=p=>typeof p==="string"&&p.length<=132000&&/^data:image\/jpeg;base64,\/9j\/[a-zA-Z0-9+/]+={0,2}$/.test(p);
function picture(kind,id){
 const p=avatars?.find(a=>a.kind===kind&&a.subject_id===id)?.photo;
 return validPhoto(p)?p:"";
}
const photoTag=p=>p?'<img class="profileImg" alt="" src="'+p+'">':"";
function avatar(kind,cls){
 const person=kind==="person",img=photoTag(picture(kind,person?session.user.id:family.id));
 if(!person&&!owner())return '<div class="'+cls+'">'+img+'</div>';
 const label=person?"Đổi ảnh cá nhân":"Đổi ảnh gia đình";
 return '<button type="button" class="'+cls+' editPhoto" data-photo="'+kind+'" aria-label="'+label+'" title="'+label+'">'+(img||(person?I("CircleUserRound",24):""))+'</button>';
}
async function resizeAvatar(file){
 if(!["image/jpeg","image/png","image/webp"].includes(file.type)||file.size>10*1024*1024)
  throw Error("Chọn ảnh JPG, PNG hoặc WebP không quá 10 MB.");
 const url=URL.createObjectURL(file),image=new Image();
 try{
  image.src=url;await image.decode();
  const width=image.naturalWidth,height=image.naturalHeight,side=Math.min(width,height);
  if(!side||width*height>48000000)throw Error("Ảnh quá lớn. Vui lòng chọn ảnh nhỏ hơn.");
  const canvas=document.createElement("canvas");canvas.width=canvas.height=320;
  const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,320,320);
  ctx.drawImage(image,(width-side)/2,(height-side)/2,side,side,0,0,320,320);
  for(const quality of [.88,.72,.55]){
   const p=canvas.toDataURL("image/jpeg",quality);
   if(validPhoto(p))return p;
  }
  throw Error("Không thể thu nhỏ ảnh. Vui lòng chọn ảnh khác.");
 }finally{URL.revokeObjectURL(url)}
}
async function setAvatar(kind,photo){
 if(!session||!family||!["person","family"].includes(kind)||(kind==="family"&&!owner()))throw Error("Bạn không có quyền đổi ảnh này.");
 const id=kind==="family"?family.id:session.user.id,uid=session.user.id;
 const key={family_id:family.id,kind,subject_id:id};
 const table=db.from("cherry_avatars");
 const match=q=>q.eq("family_id",key.family_id).eq("kind",kind).eq("subject_id",id);
 if(photo&&!validPhoto(photo))throw Error("Ảnh không hợp lệ.");
 if(photo){
  const updated=await check(match(table.update({photo})).select("subject_id"));
  if(!updated.length)await check(db.from("cherry_avatars").insert({...key,photo}));
 }else await check(match(table.delete()));
 if(session?.user.id!==uid||family?.id!==key.family_id)return;
 avatars=(avatars||[]).filter(a=>a.kind!==kind||a.subject_id!==id);
 if(photo)avatars.push({...key,photo});
 appView();
}
function photoEditor(body,kind){
 const person=kind==="person",current=picture(kind,person?session.user.id:family.id);
 body.innerHTML=`<div id="photoPreview" class="familyPhoto">${photoTag(current)}</div>
 <p>${person?"Thành viên trong gia đình có thể xem ảnh của bạn.":"Ảnh này hiển thị cho cả gia đình."}</p>
 ${field("Chọn ảnh JPG, PNG hoặc WebP (tối đa 10 MB)",'<input type="file" id="photoFile" accept="image/jpeg,image/png,image/webp">')}
 ${btn("Lưu ảnh","Check","savePhoto")}${current?btn("Dùng ảnh mặc định","RefreshCw","resetPhoto","plain"):""}`;
 const input=$("photoFile"),save=$("savePhoto"),reset=$("resetPhoto");
 let selected="",pending=false;
 save.disabled=true;
 input.onchange=async()=>{
  const file=input.files[0];if(!file)return;
  save.disabled=input.disabled=true;if(reset)reset.disabled=true;
  selected="";msg("Đang xử lý ảnh…");
  try{selected=await resizeAvatar(file);$("photoPreview").innerHTML=photoTag(selected);msg("Ảnh xem trước đã được cắt vuông từ giữa.");save.disabled=false}
  catch(e){$("photoPreview").innerHTML=photoTag(current);msg(e.name==="Error"?e.message:"Không đọc được ảnh. Vui lòng chọn ảnh khác.",true)}
  finally{input.disabled=false;if(reset)reset.disabled=false;input.value=""}
 };
 const submit=(id,p)=>run(id,async()=>{
  if(pending)return;
  pending=input.disabled=true;save.disabled=true;if(reset)reset.disabled=true;
  try{await setAvatar(kind,p)}catch{throw Error("Chưa lưu được ảnh. Kiểm tra kết nối hoặc tải lại ứng dụng.")}
  finally{pending=input.disabled=false;save.disabled=!selected;if(reset)reset.disabled=false}
 });
 save.onclick=()=>submit("savePhoto",selected);
 if(reset)reset.onclick=()=>submit("resetPhoto","");
}

// Per-account, on this device. The in-app banner and system notifications are independent.
const reminderKey=()=>"cherry:daily:"+session.user.id;
let fallbackPref={};
function reminderPref(){
 try{return localStorage.getItem(reminderKey())||fallbackPref[reminderKey()]}catch{return fallbackPref[reminderKey()]}
}
function setReminder(value){
 fallbackPref[reminderKey()]=value;
 try{localStorage.setItem(reminderKey(),value)}catch{}
 refreshReminder();
}

let reminderNoticePending="";
async function createDailyNotification(date){
 if(!db||!session||!family||reminderNoticePending===session.user.id+":"+date)return;
 reminderNoticePending=session.user.id+":"+date;
 try{
  const {error}=await db.from("cherry_notifications").upsert({
   family_id:family.id,user_id:session.user.id,type:"reminder",
   title:"Nhắc nhập chi tiêu",body:"Cherry nhắc bạn nhập các khoản chi tiêu hôm nay.",
   target:"expense",dedupe_key:"daily-expense-"+date
  },{onConflict:"user_id,dedupe_key",ignoreDuplicates:true});
  if(error)throw error;
  notifications=await check(db.from("cherry_notifications").select("*").eq("family_id",family.id).eq("user_id",session.user.id).order("created_at",{ascending:false}).limit(100));
  updateBellCount();
 }catch(e){console.warn("Không lưu được thông báo nhắc chi tiêu:",e);reminderNoticePending="";}
}
function updateBellCount(){
 const bell=$("bell");if(!bell)return;
 const count=notifications.filter(n=>!n.read_at).length;
 bell.innerHTML=I("Bell",20)+(count?'<span class="bellCount">'+(count>99?"99+":count)+'</span>':"");
 bell.setAttribute("aria-label",count?"Thông báo, "+count+" chưa đọc":"Thông báo");
}
function refreshReminder(now=new Date()){
 const bar=$("dailyReminder");if(!bar||!session||!family)return;

 const date=now.toLocaleDateString("sv-SE",{timeZone:"Asia/Ho_Chi_Minh"});
 const hour=Number(now.toLocaleString("en-GB",{timeZone:"Asia/Ho_Chi_Minh",hour:"2-digit",hourCycle:"h23"}));
 const pref=reminderPref();
 if(hour>=21&&pref!=="off")createDailyNotification(date);
 bar.hidden=hour<21||pref==="off"||pref===date;
}
function attachReminder(){
 const bar=$("dailyReminder");
 bar.innerHTML=I("BellRing",20)+'<b>Đã đến giờ nhập chi tiêu hôm nay.</b>'+btn("Nhập chi tiêu","Plus","dailyEntry","secondary")+'<button id="dailyClose" class="round" aria-label="Bỏ qua hôm nay" title="Bỏ qua hôm nay">'+I("X",17)+'</button>';
 $("dailyClose").onclick=()=>setReminder(today());
 $("dailyEntry").onclick=()=>openModal("tx");
 refreshReminder();
}
function reminderSettings(body){
 const enabled=reminderPref()!=="off",user=session.user.id;
 body.innerHTML='<p>Cherry nhắc nhập chi tiêu lúc <b>21:00 hằng ngày</b> theo giờ Việt Nam. Bật thông báo để nhận cả khi đã đóng ứng dụng.</p>'+
 '<div id="pushStatus" role="status">Đang kiểm tra thiết bị…</div>'+
 btn("Bật thông báo","BellRing","enablePush")+btn("Gửi thử","Bell","tryPush","secondary")+
 btn("Tắt thông báo","X","stopPush","plain")+
 '<label class="reminderToggle"><input type="checkbox" id="enableReminder" '+(enabled?"checked":"")+'> Hiện lời nhắc khi mở Cherry</label>'+
 '<section class="pushSoundHelp"><b>Âm thanh chuông lúc 21:00</b><p>Cherry sử dụng âm thanh thông báo mặc định của điện thoại. Để bật hoặc đổi tiếng chuông, vào Cài đặt Android → Ứng dụng → Chrome (hoặc trình duyệt đang dùng) → Thông báo → bật âm thanh cho thông báo của Cherry.</p><p>Nếu điện thoại có mục danh mục thông báo, hãy chọn danh mục Gia Đình Cherry và đặt kiểu thông báo có âm thanh, không chọn Im lặng.</p><small>Nút “Gửi thử” phía trên giúp kiểm tra cả thông báo và tiếng chuông. Âm thanh vẫn do Android quyết định khi ứng dụng đã đóng.</small></section>'+
 '<small>Trên iPhone, hãy thêm Cherry vào Màn hình chính rồi mở từ biểu tượng. Khi đăng xuất, thiết bị này ngừng nhận thông báo.</small>';
 $("enableReminder").onchange=e=>setReminder(e.target.checked?"on":"off");
 const status=$("pushStatus"),enable=$("enablePush"),test=$("tryPush"),stop=$("stopPush");
 const update=async()=>{
  const state=await deviceStatus(db,user).catch(()=>"error");
  status.textContent={on:"Đã bật trên thiết bị này.",off:"Chưa bật trên thiết bị này.",denied:"Thông báo bị chặn. Hãy cho phép trong cài đặt thiết bị rồi mở lại Cherry.",unsupported:"Trình duyệt chưa hỗ trợ thông báo đẩy. Hãy mở bằng trình duyệt khác hoặc từ Màn hình chính.",error:"Không kiểm tra được. Hãy thử lại khi có mạng."}[state];
  enable.hidden=state!=="off";test.hidden=stop.hidden=state!=="on";
 };
 enable.hidden=test.hidden=stop.hidden=true;
 enable.onclick=()=>run("enablePush",async()=>{try{await enablePush(db,user);msg("Đã bật. Chọn Gửi thử để kiểm tra.")}finally{await update()}});
 stop.onclick=()=>run("stopPush",async()=>{await disablePush(db,user);await update();msg("Đã tắt thông báo trên thiết bị này.")});
 test.onclick=()=>run("tryPush",async()=>{await testPush(db,user);msg("Máy chủ đã gửi thông báo thử. Anh kiểm tra khay thông báo nhé.")});
 update();
}
function openExpenseFromPush(){
 if(!session||!family||$("modal")||$("logoutDialog"))return;
 openModal("tx");
}
function processPushLink(){
 if(!window.location?.href)return;
 const url=new URL(window.location.href);
 if(url.searchParams.get("entry")!=="expense")return;
 url.searchParams.delete("entry");
 window.history.replaceState(null,"",url);
 openExpenseFromPush();
}

function spendingInsights(items){
 const current=month;
 const shift=(ym,delta)=>{const [y,m]=ym.split("-").map(Number),d=new Date(Date.UTC(y,m-1+delta,1));return d.toISOString().slice(0,7)};
 const previous=[-1,-2,-3].map(n=>shift(current,n));
 const expense=items.filter(t=>t.kind==="expense"&&!t.transfer_group_id&&t.occurred_on);
 const priorMonths=new Set(expense.filter(t=>previous.includes(t.occurred_on.slice(0,7))).map(t=>t.occurred_on.slice(0,7)));
 if(priorMonths.size<2)return '<section class="panel"><div class="bar"><h3>Phân tích chi tiêu</h3></div><p class="muted">Cherry cần thêm dữ liệu của ít nhất 2 tháng trước để so sánh và nhận diện khoản chi tăng bất thường.</p></section>';
 const keys=new Set(expense.map(t=>t.category_id||"__other"));
 const alerts=[];
 for(const key of keys){
  const amountFor=ym=>expense.filter(t=>(t.category_id||"__other")===key&&t.occurred_on.startsWith(ym)).reduce((n,t)=>n+Number(t.amount||0),0);
  const now=amountFor(current),baseline=previous.reduce((n,m)=>n+amountFor(m),0)/3;
  if(now>0&&baseline>0&&now>=baseline*1.5&&now-baseline>=100000){
   alerts.push({name:key==="__other"?"Khác":catName(key),now,baseline,delta:now-baseline});
  }
 }
 alerts.sort((a,b)=>b.delta-a.delta);
 const body=alerts.length?alerts.slice(0,3).map(a=>'<div class="debtRow"><div><b>'+esc(a.name)+'</b><small>Tháng này: '+money(a.now)+' · Trung bình 3 tháng trước: '+money(a.baseline)+'</small></div><strong class="negative">+'+money(a.delta)+'</strong></div>').join(""):'<p class="muted">Chưa phát hiện danh mục nào tăng mạnh so với mức trung bình 3 tháng trước.</p>';
 return '<section class="panel"><div class="bar"><h3>Phân tích chi tiêu</h3><small>So sánh 3 tháng</small></div>'+body+'<small class="muted">Đây là cảnh báo tham khảo: tăng ít nhất 50% và cao hơn trung bình ít nhất 100.000đ. Không tự kết luận giao dịch sai.</small></section>';
}
function cashflowForecast(items,balance){
 const shift=(ym,delta)=>{const [y,m]=ym.split("-").map(Number),d=new Date(Date.UTC(y,m-1+delta,1));return d.toISOString().slice(0,7)};
 const current=today().slice(0,7),months=[-1,-2,-3].map(n=>shift(current,n));
 const history=items.filter(t=>t.occurred_on&&months.includes(t.occurred_on.slice(0,7))&&!t.transfer_group_id);
 const used=months.filter(m=>history.some(t=>t.occurred_on.startsWith(m)));
 const net=history.reduce((n,t)=>n+(t.kind==="income"?1:-1)*Number(t.amount||0),0);
 const averageMonthly=used.length?net/used.length:0;
 const projected=balance+averageMonthly;
 const horizon=new Date(Date.now()+30*86400000).toLocaleDateString("sv-SE",{timeZone:"Asia/Ho_Chi_Minh"});
 const dueBills=bills.filter(b=>b.active&&b.scope===scope&&(scope==="family"||b.user_id===session.user.id)&&b.next_due_date>=today()&&b.next_due_date<=horizon);
 const duePlans=installments.filter(p=>p.status==="open"&&p.scope===scope&&(scope==="family"||p.user_id===session.user.id)&&p.next_due_date&&p.next_due_date>=today()&&p.next_due_date<=horizon&&Number(p.paid_installments)<Number(p.total_installments));
 const dueTotal=dueBills.reduce((n,b)=>n+Number(b.amount||0),0)+duePlans.reduce((n,p)=>n+Number(p.monthly_amount||0),0);
 const count=dueBills.length+duePlans.length;
 const estimate=used.length>=2?'<div class="cashflowNumbers"><div><small>Số dư hiện tại</small><b>'+money(balance)+'</b></div><div><small>Dự kiến sau 30 ngày</small><b class="'+(projected>=0?"positive":"negative")+'">'+money(projected)+'</b></div></div><small class="muted">Ước tính theo mức thu trừ chi trung bình của '+used.length+' tháng đã qua; không phải số dư cam kết.</small>':'<p class="muted">Cần có dữ liệu thu chi của ít nhất 2 tháng trước để dự báo đáng tin cậy hơn.</p>';
 const due=count?'<div class="cashflowDue"><span>Khoản đến hạn trong 30 ngày ('+count+')</span><b class="negative">'+money(dueTotal)+'</b></div>':'<div class="cashflowDue"><span>Chưa có hóa đơn hoặc kỳ trả góp đến hạn trong 30 ngày.</span></div>';
 const warning=count&&balance<dueTotal?'<p class="cashflowWarning">Số dư hiện tại thấp hơn tổng các khoản đã lên lịch trong 30 ngày tới. Gia đình nên kiểm tra kế hoạch thanh toán.</p>':'';
 return '<section class="panel cashflowPanel"><div class="bar"><h3>Dự báo dòng tiền</h3><small>30 ngày tới</small></div>'+estimate+due+warning+'</section>';
}
function appView(){
 const vw=visibleWallets(),vt=visibleTx(),mt=vt.filter(t=>t.occurred_on?.startsWith(month));
 const inc=sum(mt,"income"),out=sum(mt,"expense"),bal=vw.reduce((s,w)=>s+Number(w.opening_balance||0),0)+sum(vt,"income")-sum(vt,"expense");
 const home=tab==="overview",title=names[tab]||titleFor(tab),isReport=tab==="reports";
 const hours=Number(new Date().toLocaleString("en-GB",{hour:"2-digit",hourCycle:"h23",timeZone:"Asia/Ho_Chi_Minh"}));
 const hello="Chào buổi "+(hours<12?"sáng":hours<18?"chiều":"tối")+"!";
 const picker=`<label class="picker">${I("CalendarDays",17)}<span>${isReport&&period==="year"?"Năm "+month.slice(0,4):isReport&&period==="quarter"?"Quý "+Math.ceil(Number(month.slice(5))/3)+"/"+month.slice(0,4):periodText(month)}</span>${I("ChevronDown",16)}<input type="month" id="month" value="${month}" aria-label="Chọn tháng"></label>`;
 const bookSwitch=`<div class="segments books"><button data-scope="family" class="${scope==="family"?"on":""}">Sổ chung</button><button data-scope="personal" class="${scope==="personal"?"on":""}">Sổ riêng</button></div>`;
 const now=month===today().slice(0,7)?"tháng này":month.slice(5)+"/"+month.slice(0,4);
 const unreadCount=notifications.filter(n=>!n.read_at).length;
 const greeting=`<div class="greeting">${avatar("family","avatar")}<div><small>${hello}</small><h1>${esc(family.name)}</h1></div><button class="round bellButton" id="bell" aria-label="Thông báo">${I("Bell",20)}${unreadCount?`<span class="bellCount">${unreadCount>99?"99+":unreadCount}</span>`:""}</button></div>`;
 root.innerHTML=`<div class="shell"><aside>${brand()}<div class="sideNav">${nav.slice(0,6).map(navButton).join("")}</div>
 <div class="account"><div>${avatar("person","accountPhoto")}<b>${esc(displayName())}</b></div>${btn("Đăng xuất","LogOut","logout","signout")}</div></aside>
 <main class="main ${home?"home":""}"><header>${home?greeting:`<div class="pageHeading"><button class="back" id="back" aria-label="Quay lại">${I("ArrowLeft")}</button><h1>${title}</h1></div>`}
 <div class="controls">${names[tab]?"":bookSwitch}${home||["transactions","budgets","reports"].includes(tab)?picker:""}${!names[tab]?btn("Thêm giao dịch","Plus","addTx"):""}</div></header>
 <section id="dailyReminder" hidden role="status"></section><div id="page"></div></main>
 <nav class="bottom">${nav.slice(0,2).map(navButton).join("")}<button class="fab" id="mobileAdd" aria-label="Thêm giao dịch">${I("Plus",29)}</button>${nav.slice(4,6).map(navButton).join("")}</nav></div>`;
 attachReminder();
 const page=$("page");
 const add=()=>openModal("tx");
 if($("addTx"))$("addTx").onclick=add;
 $("mobileAdd").onclick=add;
 if($("back"))$("back").onclick=()=>go(["members","settings"].includes(tab)?"family":"overview");
 if($("month"))$("month").onchange=e=>{if(e.target.value)month=e.target.value;appView()};
 if($("bell"))$("bell").onclick=()=>openModal("alerts");
 $("logout").onclick=logout;
 if(home){
  page.innerHTML=`<section class="hero"><div class="house"></div><div class="balance"><div><small>Tổng số dư</small><strong id="balance"></strong></div><button class="round" id="eye"></button></div></section>
  ${sums(inc,out,now)}
  <div class="net homeNet"><b>Thu trừ chi trong ${now}</b><strong class="${inc>=out?"positive":"negative"}">${money(inc-out)}</strong></div>
  <div class="shortcuts">${[nav[1],nav[3],nav[2],nav[4]].map(n=>quick(n)).join("")}</div>
  <div class="homeGrid">${panel("Chi tiêu theo danh mục",breakdown(mt,true),"reports")}${panel("Giao dịch gần đây",mt.slice(0,5).map(txRow).join("")||empty("Chưa có giao dịch trong tháng này."),"transactions")}</div>`;
  const showBalance=()=>{$("balance").textContent=hidden?"••••••••":money(bal);$("eye").innerHTML=I(hidden?"EyeOff":"Eye");$("eye").setAttribute("aria-label",hidden?"Hiện số dư":"Ẩn số dư")};
  showBalance();$("eye").onclick=()=>{hidden=!hidden;showBalance()};
 }else if(tab==="transactions")transactions(mt,inc,out);
 else if(tab==="wallets"){if(fundBalanceYear!==null)fundBalancePage(vw,vt,fundBalanceYear);else walletPage(vw,vt);}
 else if(tab==="budgets")budgetPage(mt,out);
  else if(tab==="debts")debtPage();
  else if(tab==="installments")installmentPage();
  else if(tab==="bills")billPage();
  else if(tab==="savings")savingsPage(); else if(tab==="assets")assetsPage(); else if(tab==="calendar")calendarPage(); else if(tab==="activity")activityPage();
 else if(isReport)report(vt);
 else if(tab==="family"){
  const groups=[
   {title:"Tài chính gia đình",tone:"blue",items:nav.slice(8,13)},
   {title:"Thu – Chi",tone:"green",items:nav.slice(1,3)},
   {title:"Kế hoạch và báo cáo",tone:"orange",items:nav.slice(3,5)},
   {title:"Sổ chi tiêu",tone:"violet",items:[["family","Sổ chung","BookOpen","green","Chi tiêu gia đình"],["personal","Sổ riêng","BookLock","violet","Chi tiêu cá nhân"]]},
   {title:"Gia đình và hệ thống",tone:"pink",items:[nav[6],nav[7],nav[13],nav[14]]}
  ];
  page.innerHTML=`<div class="functionSections">${groups.map(g=>`<section class="functionSection ${g.tone}"><div class="functionSectionHead"><span class="functionSectionMark"></span><h2>${g.title}</h2><small>${g.items.length} chức năng</small></div><div class="functionGrid">${g.items.map(n=>quick(n,true)).join("")}</div></section>`).join("")}</div>
  <div class="box accountbar">${avatar("family","avatar")}<div><b>${esc(family.name)}</b><small>${members.length} thành viên</small></div>${btn("Đăng xuất","LogOut","logoutMore","signout")}</div>`;
  $("logoutMore").onclick=logout;
 }else if(tab==="members"||tab==="settings")familyPage();
 root.querySelectorAll("[data-photo]").forEach(b=>b.onclick=()=>openModal("photo",b.dataset.photo));
 root.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>{
  const target=b.dataset.tab;
  if(b.classList.contains("quick")&&["family","personal"].includes(target)){scope=target;go("overview")}else go(target);
 });
 root.querySelectorAll("[data-scope]").forEach(b=>b.onclick=()=>{scope=b.dataset.scope;appView()});
}
function transactions(mt,inc,out){
 const page=$("page");let filter="all";
 page.innerHTML=sums(inc,out)+`<div class="tools"><div class="segments">${["Tất cả","Thu","Chi"].map((v,i)=>`<button class="${i?"":"on"}" data-filter="${["all","income","expense"][i]}">${v}</button>`).join("")}</div>
 <div class="search">${I("Search",19)}<input id="query" type="search" aria-label="Tìm giao dịch" placeholder="Tìm giao dịch"></div>
 ${btn("Excel (.xlsx)","Download","export","secondary")}</div><div id="exportError" role="status"></div><section class="panel"><div class="bar"><h3>${periodText(month)}</h3><small id="count"></small></div><div id="list"></div><div id="txPagination"></div></section>`;
 let list=[],pageIndex=0;
 const pageSize=30;
 const renderPage=()=>{
  const totalPages=Math.max(1,Math.ceil(list.length/pageSize));pageIndex=Math.min(pageIndex,totalPages-1);
  const start=pageIndex*pageSize,visible=list.slice(start,start+pageSize);
  $("list").innerHTML=visible.map(txRow).join("")||empty(mt.length?"Không tìm thấy giao dịch phù hợp.":"Chưa có giao dịch trong tháng này.");
  $("count").textContent=list.length+" giao dịch";
  $("txPagination").innerHTML=list.length>pageSize?'<div class="pagination"><button type="button" data-tx-prev '+(pageIndex===0?"disabled":"")+' aria-label="Trang trước">‹</button><span>Trang '+(pageIndex+1)+' / '+totalPages+'</span><button type="button" data-tx-next '+(pageIndex>=totalPages-1?"disabled":"")+' aria-label="Trang sau">›</button></div><small class="paginationMeta">Hiển thị '+(start+1)+'–'+Math.min(start+pageSize,list.length)+' / '+list.length+' giao dịch</small>':(list.length?'<small class="paginationMeta">Hiển thị '+list.length+' giao dịch</small>':"");
  $("export").disabled=!list.length;
 };
 const refresh=()=>{
  const text=$("query").value.trim().toLowerCase();
  list=mt.filter(t=>(filter==="all"||t.kind===filter)&&[t.note,catName(t.category_id),t.amount,money(t.amount)].join(" ").toLowerCase().includes(text));
  pageIndex=0;renderPage();
 };
 $("query").oninput=refresh;
 $("txPagination").onclick=e=>{if(e.target.closest("[data-tx-prev]"))pageIndex=Math.max(0,pageIndex-1);else if(e.target.closest("[data-tx-next]"))pageIndex++;else return;renderPage()};
 const filters=page.querySelectorAll("[data-filter]");
 filters.forEach(b=>b.onclick=()=>{filter=b.dataset.filter;filters.forEach(i=>i.classList.toggle("on",i===b));refresh()});
 $("export").onclick=()=>{
  try{
   const names=new Map(visibleWallets().map(w=>[w.id,w.name])),personal=scope==="personal";
   const rows=list.map(t=>({...t,category:t.transfer_group_id?"Chuyển tiền nội bộ":catName(t.category_id),wallet:names.get(t.wallet_id)||"",created_by_name:creatorName(t.created_by),performed_by_name:performerName(t)}));
   const blob=makeXlsx(rows,personal?"Sổ riêng":"Sổ chung",periodText(month));
   const a=document.createElement("a");a.download="gia-dinh-cherry-"+(personal?"so-rieng":"so-chung")+"-"+month+".xlsx";
   a.href=URL.createObjectURL(blob);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }catch(e){$("exportError").textContent=e.message||"Không thể tạo tệp Excel. Vui lòng thử lại."}
 };
 refresh();
}
function walletPage(vw,vt){
 const amounts=vw.map(w=>{const items=vt.filter(t=>t.wallet_id===w.id);return Number(w.opening_balance||0)+sum(items,"income",true)-sum(items,"expense",true)});
 $("page").innerHTML=`<div class="bar walletActions"><h3>Tổng số dư: ${money(amounts.reduce((a,b)=>a+b,0))}</h3><div>${btn("Chuyển tiền","ArrowLeftRight","transferWallet","secondary")}${btn("Lịch sử quỹ","ChartNoAxesCombined","fundHistory","secondary")}${btn("Thêm ví","Plus","newWallet")}</div></div>
 <div class="walletList">${vw.map((w,i)=>`<button class="wallet ${["green","violet","orange","blue"][i%4]}" data-wallet="${i}">${glyph(scope==="family"?"House":"UserRound","") }<div><b>${esc(w.name)}</b><strong>${money(amounts[i])}</strong></div>${I("ChevronRight",20)}</button>`).join("")||empty("Chưa có ví trong sổ này.")}</div>`;
 $("transferWallet").disabled=false;
 $("transferWallet").onclick=async()=>{if(vw.length<2){if(await appConfirm({title:"Chưa đủ ví để chuyển tiền",message:"Chuyển tiền cần ít nhất hai ví trong cùng một sổ. Hiện tại sổ này chỉ có một ví. Bạn có muốn tạo thêm ví ngay không?",confirmText:"Thêm ví"}))openModal("wallet");return}openModal("transfer")};
 $("newWallet").onclick=()=>openModal("wallet");
 $("fundHistory").onclick=()=>{fundBalanceYear=Number(month.slice(0,4));fundBalancePage(vw,vt,fundBalanceYear)};
 root.querySelectorAll("[data-wallet]").forEach(b=>b.onclick=()=>openModal("details",vw[Number(b.dataset.wallet)]));
}
function debtPage(){
  const rows=debts.filter(d=>d.scope===scope&&(scope==="family"||d.user_id===session.user.id));
  const lent=rows.filter(d=>d.direction==="lent"&&d.status!=="settled").reduce((n,d)=>n+Number(d.remaining_amount),0);
  const borrowed=rows.filter(d=>d.direction==="borrowed"&&d.status!=="settled").reduce((n,d)=>n+Number(d.remaining_amount),0);
  const fmtDate=d=>d?d.split("-").reverse().join("/"):"Chưa hẹn";

  $("page").innerHTML=`<div class="debtSummary"><article><small>Người khác còn nợ gia đình</small><b class="positive">${money(lent)}</b></article><article><small>Gia đình còn phải trả</small><b class="negative">${money(borrowed)}</b></article></div>
  <div class="bar"><h3>Danh sách công nợ</h3>${btn("Thêm khoản","Plus","newDebt")}</div>
  <section class="panel">${rows.length?rows.sort((a,b)=>(a.due_date||"9999").localeCompare(b.due_date||"9999")).map(d=>`<div class="debtRow"><div class="debtHead"><div><b>${esc(d.person_name)}</b><small>${d.direction==="lent"?"Cho vay · phải thu":"Đi vay · phải trả"} · Hạn: ${fmtDate(d.due_date)}</small></div><button type="button" class="${d.direction==="lent"?"positive":"negative"} financeAmountLink" data-finance-menu="debt" data-finance-id="${esc(d.id)}">${money(d.remaining_amount)}</button></div><small>Ban đầu: ${money(d.amount)}${d.note?" · "+esc(d.note):""}</small><div class="debtActions"><span class="debtStatus ${d.status==="settled"?"settled":""}">${d.status==="settled"?"Đã tất toán":"Đang mở"}</span>${d.status!=="settled"?`<button class="link" data-repay="${esc(d.id)}">Ghi nhận trả nợ</button>`:""}</div></div>`).join(""):empty("Chưa có khoản công nợ trong sổ này.")}</section>`;
  $("newDebt").onclick=()=>openModal("debt");
  root.querySelectorAll("[data-repay]").forEach(b=>b.onclick=()=>openModal("debtRepay",rows.find(d=>d.id===b.dataset.repay)));
}
function installmentPage(){
 const rows=installments.filter(p=>p.scope===scope&&(scope==="family"||p.user_id===session.user.id));
 const open=rows.filter(p=>p.status==="open");
 const remaining= p=>Number(p.monthly_amount)*(Number(p.total_installments)-Number(p.paid_installments));
 const total=open.reduce((n,p)=>n+remaining(p),0);
 const fmt=d=>d?d.split("-").reverse().join("/"):"Chưa đặt";
 $("page").innerHTML=`<div class="debtSummary"><article><small>Khoản trả góp đang mở</small><b>${open.length} khoản</b></article><article><small>Tổng tiền các kỳ còn lại</small><b class="negative">${money(total)}</b></article></div><div class="bar"><h3>Danh sách trả góp</h3>${btn("Thêm khoản","Plus","newInstallment")}</div><section class="panel">${rows.length?rows.sort((a,b)=>(a.next_due_date||"9999").localeCompare(b.next_due_date||"9999")).map(p=>{const left=Number(p.total_installments)-Number(p.paid_installments);const due=p.next_due_date&&p.next_due_date<today()&&p.status==="open";return `<div class="debtRow"><div class="debtHead"><div><b>${esc(p.title)}</b><small>${esc(p.provider||"")}${p.provider?" · ":""}Kỳ ${p.paid_installments}/${p.total_installments}</small></div><button type="button" class="negative installmentAmountLink" data-installment-menu="${esc(p.id)}" aria-label="Quản lý khoản trả góp ${esc(p.title)}">${money(remaining(p))}</button></div><small>Mỗi kỳ: ${money(p.monthly_amount)} · Kỳ tiếp: ${fmt(p.next_due_date)}</small><div class="debtActions"><span class="debtStatus ${p.status==="settled"?"settled":due?"overdue":""}">${p.status==="settled"?"Đã tất toán":due?"Quá hạn":"Còn "+left+" kỳ"}</span><div class="installmentActions">${p.status==="open"?`<button class="link" data-installpay="${esc(p.id)}">Ghi nhận thanh toán</button>`:""}</div></div></div>`}).join(""):empty("Chưa có khoản trả góp nào.")}</section>`;
 $("newInstallment").onclick=()=>openModal("installment");
 root.querySelectorAll("[data-installpay]").forEach(b=>b.onclick=()=>openModal("installmentPay",rows.find(p=>p.id===b.dataset.installpay)));
 root.querySelectorAll("button[data-installment-menu]").forEach(b=>{b.style.touchAction="manipulation";b.style.userSelect="none";b.onclick=e=>{e.preventDefault();e.stopPropagation();const id=String(b.getAttribute("data-installment-menu")||"");const plan=rows.find(p=>String(p.id)===id);if(!plan){msg("Không tìm thấy khoản trả góp này. Vui lòng tải lại danh sách.");return}openModal("installmentActions",plan)}});
 root.querySelectorAll("[data-edit-installment]").forEach(b=>b.onclick=()=>openModal("installmentEdit",rows.find(p=>p.id===b.dataset.editInstallment)));
 root.querySelectorAll("[data-delete-installment]").forEach(b=>b.onclick=async()=>{
  const plan=rows.find(p=>p.id===b.dataset.deleteInstallment);if(!plan)return;
  if(!await appConfirm({title:"Xóa khoản trả góp?",message:"Xóa khoản trả góp “"+plan.title+"”? Lịch sử thanh toán của khoản này cũng sẽ bị xóa. Thao tác không thể hoàn tác.",confirmText:"Xóa khoản",danger:true}))return;
  run("deleteInstallment_"+plan.id,async()=>{
   const removed=await check(db.from("installment_plans").delete().eq("id",plan.id).eq("family_id",family.id).select("id"));
   if(!removed?.length)throw Error("Không thể xóa khoản trả góp. Hãy kiểm tra quyền quản trị.");
   await load();
  });
 });
}
function billPage(){
 const rows=bills.filter(b=>b.scope===scope&&(scope==="family"||b.user_id===session.user.id));
 const active=rows.filter(b=>b.active),due=active.filter(b=>b.next_due_date<=today());
 const total=due.reduce((n,b)=>n+Number(b.amount),0);
 const fmt=d=>d?d.split("-").reverse().join("/"):"";
 $("page").innerHTML=`<div class="debtSummary"><article><small>Hóa đơn đến hạn / quá hạn</small><b class="${due.length?"negative":""}">${due.length} khoản</b></article><article><small>Tổng tiền cần thanh toán</small><b class="negative">${money(total)}</b></article></div><div class="bar"><h3>Hóa đơn định kỳ</h3>${btn("Thêm hóa đơn","Plus","newBill")}</div><section class="panel">${active.length?active.sort((a,b)=>a.next_due_date.localeCompare(b.next_due_date)).map(b=>{const overdue=b.next_due_date<today();const dueNow=b.next_due_date===today();return `<div class="debtRow"><div class="debtHead"><div><b>${esc(b.title)}</b><small>${esc(b.payee||"")}${b.payee?" · ":""}${b.frequency==="monthly"?"Hàng tháng":b.frequency==="quarterly"?"Hàng quý":"Hàng năm"}</small></div><button type="button" class="negative financeAmountLink" data-finance-menu="bill" data-finance-id="${esc(b.id)}">${money(b.amount)}</button></div><small>Hạn thanh toán: ${fmt(b.next_due_date)}${b.note?" · "+esc(b.note):""}</small><div class="debtActions"><span class="debtStatus ${overdue?"overdue":dueNow?"dueToday":"open"}">${overdue?"Quá hạn":dueNow?"Đến hạn hôm nay":"Sắp đến hạn"}</span><button class="link" data-billpay="${esc(b.id)}">Đã thanh toán</button></div></div>`}).join(""):empty("Chưa có hóa đơn định kỳ đang hoạt động.")}</section>`;
 $("newBill").onclick=()=>openModal("bill");
 root.querySelectorAll("[data-billpay]").forEach(b=>b.onclick=()=>openModal("billPay",active.find(x=>x.id===b.dataset.billpay)));
 root.querySelectorAll("[data-finance-menu=\"bill\"]").forEach(b=>b.onclick=e=>{e.preventDefault();e.stopPropagation();const item=active.find(x=>String(x.id)===b.dataset.financeId);if(item)openModal("billActions",item)});
}
async function syncBillNotifications(){
 const horizon=new Date(Date.now()+7*86400000).toLocaleDateString("sv-SE",{timeZone:"Asia/Ho_Chi_Minh"});
 const dueBills=bills.filter(b=>b.active&&b.next_due_date<=horizon&&(b.scope==="family"||b.user_id===session.user.id));
 const duePlans=installments.filter(p=>p.status==="open"&&Number(p.paid_installments)<Number(p.total_installments)&&p.next_due_date&&p.next_due_date<=horizon&&(p.scope==="family"||p.user_id===session.user.id));
 for(const b of dueBills){
  const overdue=b.next_due_date<today();
  const {error}=await db.from("cherry_notifications").upsert({family_id:family.id,user_id:session.user.id,type:"reminder",title:overdue?"Hóa đơn đã quá hạn":"Hóa đơn sắp đến hạn",body:b.title+": "+money(b.amount)+" · hạn "+b.next_due_date.split("-").reverse().join("/"),target:"bills",dedupe_key:"bill-"+b.id+"-"+b.next_due_date},{onConflict:"user_id,dedupe_key",ignoreDuplicates:true});
  if(error)throw error;
 }
 for(const p of duePlans){
  const overdue=p.next_due_date<today();
  const {error}=await db.from("cherry_notifications").upsert({family_id:family.id,user_id:session.user.id,type:"reminder",title:overdue?"Kỳ trả góp đã quá hạn":"Sắp đến hạn trả góp",body:p.title+": "+money(p.monthly_amount)+" · hạn "+p.next_due_date.split("-").reverse().join("/"),target:"installments",dedupe_key:"installment-"+p.id+"-"+p.next_due_date},{onConflict:"user_id,dedupe_key",ignoreDuplicates:true});
  if(error)throw error;
 }
 if(dueBills.length||duePlans.length){notifications=await check(db.from("cherry_notifications").select("*").eq("family_id",family.id).eq("user_id",session.user.id).order("created_at",{ascending:false}).limit(100));updateBellCount()}
}
function savingsPage(){
 const rows=goals.filter(g=>g.scope===scope&&(scope==="family"||g.user_id===session.user.id));
 const active=rows.filter(g=>g.status==="active"),total=active.reduce((n,g)=>n+Number(g.current_amount),0);
 const target=active.reduce((n,g)=>n+Number(g.target_amount),0);
 const fmt=d=>d?d.split("-").reverse().join("/"):"Chưa đặt";
 $("page").innerHTML=`<div class="debtSummary"><article><small>Quỹ đang tích lũy</small><b class="positive">${money(total)}</b></article><article><small>Mục tiêu cần đạt</small><b>${money(target)}</b></article></div><div class="bar"><h3>Mục tiêu tiết kiệm</h3>${btn("Tạo mục tiêu","Plus","newGoal")}</div><section class="panel">${rows.length?rows.map(g=>{const pct=Math.min(100,Math.round(Number(g.current_amount)/Number(g.target_amount)*100));return `<div class="goalRow"><div class="debtHead"><div><b>${esc(g.title)}</b><small>${g.status==="completed"?"Đã hoàn thành":g.status==="paused"?"Đang tạm dừng":"Mục tiêu · "+fmt(g.target_date)}</small></div><button type="button" class="positive financeAmountLink" data-finance-menu="goal" data-finance-id="${esc(g.id)}">${money(g.current_amount)}</button></div><div class="goalTrack"><i style="width:${pct}%"></i></div><small>${pct}% · Còn ${money(Math.max(0,Number(g.target_amount)-Number(g.current_amount)))} / ${money(g.target_amount)}</small><div class="debtActions"><button class="link" data-goal-entry="${esc(g.id)}" ${g.status!=="active"?"disabled":""}>Góp / rút tiền</button><button class="link" data-goal-history="${esc(g.id)}">Lịch sử</button></div></div>`}).join(""):empty("Chưa có mục tiêu tiết kiệm nào.")}</section>`;
 $("newGoal").onclick=()=>openModal("goal");
 root.querySelectorAll("[data-goal-entry]").forEach(b=>b.onclick=()=>openModal("goalEntry",rows.find(g=>g.id===b.dataset.goalEntry)));
 root.querySelectorAll("[data-goal-history]").forEach(b=>b.onclick=()=>openModal("goalHistory",rows.find(g=>g.id===b.dataset.goalHistory)));
}
function wealthOverview(vw,vt){
 const inScope=r=>r.scope===scope&&(scope==="family"||r.user_id===session.user.id);
 const assetTotal=assets.filter(a=>inScope(a)&&a.status==="owned").reduce((n,a)=>n+Number(a.current_value||0),0);
 const receivable=debts.filter(d=>inScope(d)&&d.status==="open"&&d.direction==="lent").reduce((n,d)=>n+Number(d.remaining_amount||0),0);
 const borrowed=debts.filter(d=>inScope(d)&&d.status==="open"&&d.direction==="borrowed").reduce((n,d)=>n+Number(d.remaining_amount||0),0);
 const installmentDebt=installments.filter(p=>inScope(p)&&p.status==="open").reduce((n,p)=>n+Number(p.monthly_amount||0)*Math.max(0,Number(p.total_installments)-Number(p.paid_installments)),0);
 const cash=vw.reduce((n,w)=>n+Number(w.opening_balance||0),0)+sum(vt,"income")-sum(vt,"expense");
 const net=cash+assetTotal+receivable-borrowed-installmentDebt;
 const activeGoals=goals.filter(g=>inScope(g)&&g.status==="active");
 const saved=activeGoals.reduce((n,g)=>n+Number(g.current_amount||0),0);
 const savingTarget=activeGoals.reduce((n,g)=>n+Number(g.target_amount||0),0);
 const savingPct=savingTarget>0?Math.min(100,Math.round(saved/savingTarget*100)):0;
 const months=Array.from({length:6},(_,i)=>{const d=new Date();d.setDate(1);d.setMonth(d.getMonth()-(5-i));return d.toLocaleDateString("sv-SE",{timeZone:"Asia/Ho_Chi_Minh"}).slice(0,7)});
 const stats=months.map(m=>({m,inc:sum(vt.filter(t=>t.occurred_on?.startsWith(m)),"income"),out:sum(vt.filter(t=>t.occurred_on?.startsWith(m)),"expense")}));
 const max=Math.max(1,...stats.flatMap(x=>[x.inc,x.out]));
 return '<section class="wealthPanel"><div class="wealthHeading"><div><small>TỔNG QUAN TÀI CHÍNH</small><h3>Tài sản ròng ước tính</h3></div><span class="wealthIcon">'+I("ChartNoAxesCombined",22)+'</span></div><strong class="wealthNet '+(net>=0?"positive":"negative")+'">'+money(net)+'</strong><div class="wealthGrid"><div><small>Tiền trong ví</small><b>'+money(cash)+'</b></div><div><small>Tài sản đang sở hữu</small><b>'+money(assetTotal)+'</b></div><div><small>Khoản cho vay còn thu</small><b>'+money(receivable)+'</b></div><div><small>Nợ vay còn lại</small><b class="negative">'+money(borrowed)+'</b></div><div><small>Trả góp còn lại</small><b class="negative">'+money(installmentDebt)+'</b></div></div><div class="wealthSavings"><div><b>Mục tiêu tiết kiệm</b><strong>'+money(saved)+' / '+money(savingTarget)+'</strong></div><div class="wealthSavingsTrack"><i style="width:'+savingPct+'%"></i></div><small>'+activeGoals.length+' mục tiêu đang thực hiện · '+savingPct+'% tổng kế hoạch. Quỹ tiết kiệm theo dõi riêng, không cộng vào tài sản ròng để tránh tính trùng.</small></div><div class="wealthChartTitle"><b>Thu – chi 6 tháng gần đây</b><small>Đơn vị: VNĐ</small></div><div class="wealthBars">'+stats.map(x=>'<div class="wealthMonth"><div class="wealthBarPair"><i title="Thu '+money(x.inc)+'" class="wealthIncome" style="height:'+Math.max(x.inc?3:0,x.inc/max*68)+'px"></i><i title="Chi '+money(x.out)+'" class="wealthExpense" style="height:'+Math.max(x.out?3:0,x.out/max*68)+'px"></i></div><small>'+x.m.slice(5)+'/'+x.m.slice(2,4)+'</small></div>').join("")+'</div><div class="wealthLegend"><span><i class="wealthIncome"></i>Thu</span><span><i class="wealthExpense"></i>Chi</span></div></section>';
}
async function activityPage(){
 const host=$("page");host.innerHTML="<section class=\"panel\"><div class=\"empty\">Đang tải nhật ký hoạt động…</div></section>";
 try{
  const rows=await check(db.from("activity_logs").select("*").eq("family_id",family.id).order("created_at",{ascending:false}).limit(100));
  const labels={transactions:"Giao dịch",wallets:"Ví tiền",budgets:"Ngân sách",debts:"Công nợ",installment_plans:"Trả góp",recurring_bills:"Hóa đơn định kỳ",savings_goals:"Quỹ tiết kiệm",family_assets:"Tài sản",family_events:"Lịch gia đình",family_members:"Thành viên"};
  const actions={create:"đã thêm",update:"đã chỉnh sửa",delete:"đã xóa"};
  let pageIndex=0;const pageSize=30;
  const renderActivity=()=>{
   const totalPages=Math.max(1,Math.ceil(rows.length/pageSize));pageIndex=Math.min(pageIndex,totalPages-1);
   const start=pageIndex*pageSize,visible=rows.slice(start,start+pageSize);
   const entries=visible.map(r=>{const who=members.find(m=>m.user_id===r.actor_id)?.display_name||"Thành viên";const when=new Date(r.created_at).toLocaleString("vi-VN",{dateStyle:"short",timeStyle:"short"});return "<div class=\"activityRow\"><span class=\"activityDot\"></span><div><b>"+esc(who)+"</b> "+(actions[r.action]||"đã thao tác")+" <b>"+esc(labels[r.entity_type]||r.entity_type)+"</b><small>"+esc(when)+"</small></div></div>"}).join("");
   const pager=rows.length>pageSize?'<div class="pagination"><button type="button" data-activity-prev '+(pageIndex===0?"disabled":"")+' aria-label="Trang trước">‹</button><span>Trang '+(pageIndex+1)+' / '+totalPages+'</span><button type="button" data-activity-next '+(pageIndex>=totalPages-1?"disabled":"")+' aria-label="Trang sau">›</button></div><small class="paginationMeta">Hiển thị '+(start+1)+'–'+Math.min(start+pageSize,rows.length)+' / '+rows.length+' thao tác</small>':(rows.length?'<small class="paginationMeta">Hiển thị '+rows.length+' thao tác</small>':"");
   host.innerHTML="<section class=\"panel\"><div class=\"bar\"><h3>Hoạt động gần đây</h3><small>"+rows.length+" thao tác mới nhất</small></div>"+(entries||empty("Chưa có hoạt động được ghi nhận."))+pager+"</section>";
  };
  host.onclick=e=>{if(e.target.closest("[data-activity-prev]"))pageIndex=Math.max(0,pageIndex-1);else if(e.target.closest("[data-activity-next]"))pageIndex++;else return;renderActivity()};
  renderActivity();
 }catch(e){host.innerHTML="<section class=\"panel\">"+empty("Không tải được nhật ký hoạt động: "+(e.message||"Lỗi kết nối"))+"</section>"}
}
function calendarPage(){
 const rows=events.filter(e=>e.scope===scope&&(scope==="family"||e.user_id===session.user.id));
 const labels={birthday:"Sinh nhật",appointment:"Lịch hẹn",school:"Trường học",payment:"Thanh toán",task:"Công việc",other:"Khác"};
 const pending=rows.filter(e=>e.status==="open"),todayRows=pending.filter(e=>e.event_date===today());
 $("page").innerHTML="<div class=\"debtSummary\"><article><small>Sự kiện hôm nay</small><b>"+todayRows.length+"</b></article><article><small>Việc chưa hoàn thành</small><b>"+pending.length+"</b></article></div><div class=\"bar\"><h3>Lịch gia đình</h3>"+btn("Thêm sự kiện","Plus","newEvent")+"</div><section class=\"panel\">"+(rows.length?[...rows].sort((a,b)=>a.event_date.localeCompare(b.event_date)||(a.event_time||"").localeCompare(b.event_time||"")).map(e=>"<div class=\"debtRow\"><div class=\"debtHead\"><div><b>"+esc(e.title)+"</b><small>"+(labels[e.category]||"Khác")+" · "+e.event_date.split("-").reverse().join("/")+(e.event_time?" · "+e.event_time.slice(0,5):"")+"</small></div><span class=\"debtStatus\">"+(e.status==="done"?"Hoàn thành":e.status==="cancelled"?"Đã hủy":"Chưa xong")+"</span></div>"+(e.note?"<small>"+esc(e.note)+"</small>":"")+(e.status==="open"?"<div class=\"debtActions\"><small>Nhắc trước: "+(e.reminder_minutes===1440?"1 ngày":e.reminder_minutes===60?"1 giờ":e.reminder_minutes?e.reminder_minutes+" phút":"Đúng ngày")+"</small><button class=\"link\" data-event-done=\""+esc(e.id)+"\">Đánh dấu xong</button></div>":"")+"</div>").join(""):empty("Chưa có sự kiện. Hãy thêm sinh nhật, lịch hẹn hoặc công việc gia đình."))+"</section>";
 $("newEvent").onclick=()=>openModal("event");
 root.querySelectorAll("[data-event-done]").forEach(b=>b.onclick=()=>run("eventDone",async()=>{await check(db.from("family_events").update({status:"done",updated_at:new Date().toISOString()}).eq("id",b.dataset.eventDone).eq("family_id",family.id));await load()}));
}
async function syncEventNotifications(){
 const day=today(),now=Date.now();
 const due=events.filter(e=>e.status==="open"&&e.event_date===day&&(e.scope==="family"||e.user_id===session.user.id)&&(!e.event_time||now>=new Date(e.event_date+"T"+e.event_time).getTime()-Number(e.reminder_minutes||0)*60000));
 for(const e of due){const {error}=await db.from("cherry_notifications").upsert({family_id:family.id,user_id:session.user.id,type:"reminder",title:"Nhắc lịch: "+e.title,body:e.event_date.split("-").reverse().join("/")+(e.event_time?" · "+e.event_time.slice(0,5):""),target:"calendar",dedupe_key:"family-event-"+e.id+"-"+e.event_date},{onConflict:"user_id,dedupe_key",ignoreDuplicates:true});if(error)throw error;}
 if(due.length){notifications=await check(db.from("cherry_notifications").select("*").eq("family_id",family.id).eq("user_id",session.user.id).order("created_at",{ascending:false}).limit(100));updateBellCount()}
}
function assetsPage(){
 const rows=assets.filter(a=>a.status==="owned"&&a.scope===scope&&(scope==="family"||a.user_id===session.user.id));
 const total=rows.reduce((n,a)=>n+Number(a.current_value),0),purchase=rows.reduce((n,a)=>n+Number(a.purchase_value),0);
 const labels={real_estate:"Nhà đất",vehicle:"Phương tiện",electronics:"Điện tử",furniture:"Nội thất",gold:"Vàng / trang sức",business:"Góp vốn / kinh doanh",other:"Khác"};
 $("page").innerHTML=`<div class="debtSummary"><article><small>Tổng giá trị tài sản hiện tại</small><b class="positive">${money(total)}</b></article><article><small>Giá trị lúc mua / hình thành</small><b>${money(purchase)}</b></article></div><div class="bar"><h3>Danh mục tài sản</h3>${btn("Thêm tài sản","Plus","newAsset")}</div><section class="panel">${rows.length?rows.map(a=>`<div class="debtRow"><div class="debtHead"><div><b>${esc(a.name)}</b><small>${labels[a.category]||"Khác"}</small></div><button type="button" class="positive financeAmountLink" data-finance-menu="asset" data-finance-id="${esc(a.id)}">${money(a.current_value)}</button></div><small>Giá trị ban đầu: ${money(a.purchase_value)}${a.note?" · "+esc(a.note):""}</small><div class="debtActions"><span class="debtStatus">Đang sở hữu</span><button class="link" data-asset-edit="${esc(a.id)}">Cập nhật</button></div></div>`).join(""):empty("Chưa có tài sản trong sổ này.")}</section>`;
 $("newAsset").onclick=()=>openModal("asset");
 root.querySelectorAll("[data-asset-edit]").forEach(b=>b.onclick=()=>openModal("assetEdit",rows.find(a=>a.id===b.dataset.assetEdit)));
}
function budgetStats(b,items){
 const used=sum(items.filter(t=>!b.category_id||t.category_id===b.category_id),"expense");
 const limit=Number(b.limit_amount),pct=limit?Math.round(used/limit*100):0;
 return {used,limit,pct,name:b.category_id?catName(b.category_id):"Tổng chi tiêu"};
}

function budgetCarryovers(){
 const keyFor=b=>b.category_id||"__overall";
 const relevant=budgets.filter(b=>b.scope===scope&&(scope==="family"||b.user_id===session.user.id));
 const keys=[...new Set(relevant.map(keyFor))];
 const current=month+"-01",result={};
 const monthKey=d=>String(d||"").slice(0,7);
 const shift=(ym,delta)=>{const [y,m]=ym.split("-").map(Number),date=new Date(Date.UTC(y,m-1+delta,1));return date.toISOString().slice(0,7)};
 for(const key of keys){
  const rows=relevant.filter(b=>keyFor(b)===key);
  if(!rows.length)continue;
  const first=rows.map(b=>monthKey(b.month)).sort()[0];
  let carry=0,ym=first;
  while(ym<month){
   const row=rows.find(b=>monthKey(b.month)===ym);
   const spent=sum(visibleTx().filter(t=>t.occurred_on?.startsWith(ym)&&(key==="__overall"||t.category_id===key)),"expense");
   carry=Math.max(0,carry+Number(row?.limit_amount||0)-spent);
   ym=shift(ym,1);
  }
  if(carry>0)result[key]=carry;
 }
 return result;
}

function fundBalancePage(vw,vt,year){
 const opening=vw.reduce((s,w)=>s+Number(w.opening_balance||0),0);
 const yearStart=String(year)+"-01-01";
 const prior=vt.filter(t=>t.occurred_on&&t.occurred_on<yearStart);
 const openingYear=opening+sum(prior,"income")-sum(prior,"expense");
 const history=Array.from({length:12},(_,i)=>{
  const m=String(i+1).padStart(2,"0"),key=year+"-"+m;
  const items=vt.filter(t=>t.occurred_on?.startsWith(key));
  const nextDate=i===11?(Number(year)+1)+"-01-01":String(year)+"-"+String(i+2).padStart(2,"0")+"-01";
  const through=vt.filter(t=>t.occurred_on&&t.occurred_on<nextDate);
  return {key,month:m,income:sum(items,"income"),expense:sum(items,"expense"),balance:opening+sum(through,"income")-sum(through,"expense")};
 });
 const currentYear=Number(today().slice(0,4)),currentMonth=Number(today().slice(5,7));
 const upto=year<currentYear?12:year===currentYear?currentMonth:0;
 const visible=history.slice(0,upto),last=visible.at(-1);
 const yearItems=vt.filter(t=>t.occurred_on?.startsWith(String(year)+"-"));
 const yearIncome=sum(yearItems,"income"),yearExpense=sum(yearItems,"expense");
 const endLabel=year<currentYear?"Số dư cuối năm":"Số dư hiện tại";
 const years=[...new Set([String(currentYear),...vt.map(t=>String(t.occurred_on||"").slice(0,4)).filter(y=>/^\\d{4}$/.test(y))])].sort().reverse();
 $("page").innerHTML='<div class="fundBalanceHeading"><div><h3>Theo dõi số dư quỹ</h3><small>Tổng số tiền thực tế còn lại trong quỹ theo tháng và năm</small></div><label class="picker fundYearPicker"><span>Năm</span><select id="fundYear">'+years.map(y=>'<option value="'+y+'" '+(String(year)===y?'selected':'')+'>'+y+'</option>').join('')+'</select></label></div>'+
 '<section class="panel fundSummary"><div><small>Số dư đầu năm</small><strong>'+money(openingYear)+'</strong></div><div><small>Tổng thu trong năm</small><strong class="positive">+'+money(yearIncome)+'</strong></div><div><small>Tổng chi trong năm</small><strong class="negative">−'+money(yearExpense)+'</strong></div><div class="fundClosing"><small>'+endLabel+' '+year+'</small><strong class="positive">'+money(last?.balance??openingYear)+'</strong></div><small class="balanceExplain">Đây là số dư tiền thực tế của các ví trong '+(scope==="family"?"Sổ chung":"Sổ riêng")+'. Số dư mỗi tháng đã bao gồm số dư chuyển từ tháng trước.</small></section>'+
 '<section class="panel fundMonthPanel"><div class="bar"><h3>Số dư cuối từng tháng</h3><small>'+(scope==="family"?"Sổ chung":"Sổ riêng")+'</small></div><div class="fundMonthList">'+(visible.map(x=>'<article class="fundMonthCard"><div class="fundMonthTop"><b>Tháng '+x.month+'</b><strong class="positive">'+money(x.balance)+'</strong></div><div class="fundMonthFlow"><span>Thu <b class="positive">+'+money(x.income)+'</b></span><span>Chi <b class="negative">−'+money(x.expense)+'</b></span></div></article>').join('')||empty("Chưa có dữ liệu trong năm này."))+'</div><small class="balanceExplain">Số dư cuối tháng = số dư đầu kỳ + tổng thu − tổng chi. Các tháng sau tháng hiện tại chưa hiển thị.</small></section>'+
 '<button type="button" class="secondary" id="backWallets">'+I("ArrowLeft",18)+' Quay lại Ví tiền</button>';
 $("fundYear").onchange=()=>{fundBalanceYear=Number($("fundYear").value);fundBalancePage(visibleWallets(),visibleTx(),fundBalanceYear)};
 $("backWallets").onclick=()=>{fundBalanceYear=null;walletPage(visibleWallets(),visibleTx())};
}
function budgetPage(mt,out){
 const bs=currentBudgets(),overall=bs.find(b=>!b.category_id),carry=budgetCarryovers();
 const priorOverall=carry.__overall||0;
 const categoryCarry=Object.entries(carry).filter(([key])=>key!=="__overall").reduce((s,[,v])=>s+v,0);
 const carryTotal=overall||priorOverall?priorOverall:categoryCarry;
 const baseTotal=overall?Number(overall.limit_amount):bs.reduce((s,b)=>s+Number(b.limit_amount),0);
 const total=baseTotal+carryTotal;
 const pct=total?Math.round(out/total*100):0;
 const progress=Math.min(pct,100);
 const carryNote=carryTotal?'<p class="carryNote">Bao gồm '+money(carryTotal)+' số dư ngân sách chuyển từ tháng trước.</p>':"";
 const [budgetYear,budgetMonth]=month.split("-").map(Number),daysInMonth=new Date(budgetYear,budgetMonth,0).getDate();
 const todayMonth=today().slice(0,7),elapsedDays=month<todayMonth?daysInMonth:month===todayMonth?Number(today().slice(8,10)):0;
 const daysLeft=month<todayMonth?0:Math.max(0,daysInMonth-elapsedDays),averageDaily=elapsedDays?out/elapsedDays:0,remaining=total-out;
 const dailyAllowance=daysLeft&&total>0?Math.max(0,remaining)/daysLeft:0;
 $("page").innerHTML=`<section class="panel budgetTop"><div class="ring" style="background:conic-gradient(${pct>100?"#e33f60":"#4b9b30"} ${progress}%,#dff1d4 0)"><div><small>Đã chi</small><b class="negative">${money(out)}</b><small>${total?"/ "+money(total):"Chưa đặt hạn mức"}</small>${total?"<strong>"+pct+"%</strong>":""}</div></div>
 <div><h3>${overall?"Ngân sách tháng":"Tổng hạn mức"}</h3><strong>${money(total)}</strong>${total?"<p>"+(total>=out?"Còn lại ":"Vượt mức ")+money(Math.abs(total-out))+"</p>":""}${carryNote}</div></section>
 <section class="budgetDaily"><article><small>Chi trung bình / ngày</small><b>${money(averageDaily)}</b><span>${elapsedDays?"Tính trên "+elapsedDays+" ngày đã qua":"Chưa có ngày ghi nhận"}</span></article><article><small>Có thể chi / ngày còn lại</small><b class="${remaining<0?"negative":"positive"}">${money(dailyAllowance)}</b><span>${daysLeft?daysLeft+" ngày còn lại trong tháng":remaining<0?"Đã vượt hạn mức":"Đã hết kỳ ngân sách"}</span></article></section>
 ${carryTotal?`<section class="panel carryPanel"><b>Ngân sách dư chuyển từ tháng trước</b><strong class="positive">+${money(carryTotal)}</strong><small>Đã tự động cộng vào ngân sách tháng ${month.slice(5,7)}/${month.slice(0,4)}. Đây là hạn mức chi tiêu chuyển tiếp, không phải khoản tiền được cộng vào ví.</small></section>`:""}
 <div class="bar"><h3>Hạn mức chi tiêu</h3><div class="budgetActions">${btn("Thêm","Plus","newBudget")}</div></div>
 <section class="panel">${bs.map((b,i)=>{
  const {name,used,limit,pct}=budgetStats(b,mt),extra=carry[b.category_id||"__overall"]||0,available=limit+extra,actualPct=available?Math.round(used/available*100):0;
  return `<div class="budgetRow">${categoryIcon(name)}<div><b>${esc(name)}</b><small>${money(used)} / ${money(available)}</small>${extra?'<small class="carryInline">Gồm '+money(extra)+' chuyển từ tháng trước</small>':""}<div class="track"><i class="${actualPct>=100?"over":actualPct>=80?"near":""}" style="width:${Math.min(100,actualPct)}%"></i></div></div><strong class="${actualPct>=100?"negative":""}">${actualPct}%</strong><button class="round" data-edit="${i}" aria-label="Sửa ngân sách ${esc(name)}">${I("Pencil",17)}</button></div>`
 }).join("")||empty(carryTotal?"Chưa đặt hạn mức mới; số dư chuyển tiếp vẫn được giữ.":"Chưa có ngân sách cho tháng này.")}</section>`;
 $("newBudget").onclick=()=>openModal("budget");
 root.querySelectorAll("[data-edit]").forEach(b=>b.onclick=()=>openModal("budget",bs[Number(b.dataset.edit)]));
}
function reportPeriodSummary(vt,items,year,periodStart,periodEnd){
 const opening=visibleWallets().reduce((n,w)=>n+Number(w.opening_balance||0),0)+sum(vt.filter(t=>t.occurred_on&&t.occurred_on<periodStart),"income")-sum(vt.filter(t=>t.occurred_on&&t.occurred_on<periodStart),"expense");
 const closing=opening+sum(items,"income")-sum(items,"expense");
 const monthKeys=[];
 for(let d=new Date(periodStart+"T00:00:00");d.toISOString().slice(0,10)<periodEnd;d.setMonth(d.getMonth()+1)){
  monthKeys.push(d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0"));
 }
 const scopedBudgets=budgets.filter(b=>b.scope===scope&&(scope==="family"||b.user_id===session.user.id)&&monthKeys.includes(String(b.month||"").slice(0,7)));
 const budgetByMonth=new Map();
 for(const key of monthKeys){
  const rows=scopedBudgets.filter(b=>String(b.month||"").startsWith(key));
  const overall=rows.find(b=>!b.category_id);
  const limit=overall?Number(overall.limit_amount||0):rows.reduce((n,b)=>n+Number(b.limit_amount||0),0);
  budgetByMonth.set(key,limit);
 }
 const budgetTotal=[...budgetByMonth.values()].reduce((n,v)=>n+v,0);
 const spent=sum(items,"expense");
 const ratio=budgetTotal?Math.round(spent/budgetTotal*100):null;
 return '<section class="panel reportSummary"><div class="bar"><h3>Tổng kết tài chính</h3><small>'+ (period==="year"?"Cả năm "+year:period==="quarter"?"Quý "+Math.ceil(Number(month.slice(5))/3)+"/"+year:"Tháng "+month.slice(5,7)+"/"+year)+'</small></div>'+
 '<div class="reportSummaryGrid"><article><small>Số dư đầu kỳ</small><b>'+money(opening)+'</b></article><article><small>Số dư cuối kỳ</small><b class="'+(closing>=0?"positive":"negative")+'">'+money(closing)+'</b></article><article><small>Thu trừ chi</small><b class="'+(sum(items,"income")>=spent?"positive":"negative")+'">'+money(sum(items,"income")-spent)+'</b></article><article><small>Tỷ lệ tiết kiệm</small><b>'+(sum(items,"income")>0?Math.round((sum(items,"income")-spent)/sum(items,"income")*100)+"%":"—")+'</b></article></div>'+
 '<div class="reportBudget"><div><span>Thực hiện ngân sách</span><b>'+(budgetTotal?ratio+"%":"Chưa đặt ngân sách")+'</b></div><div class="track"><i class="'+(ratio!==null&&ratio>100?"over":ratio!==null&&ratio>=80?"near":"")+'" style="width:'+(ratio===null?0:Math.min(100,ratio))+'%"></i></div><small>'+money(spent)+' đã chi'+(budgetTotal?" / "+money(budgetTotal)+" hạn mức":"")+(ratio!==null&&ratio>100?" · Đã vượt "+money(spent-budgetTotal):"")+'</small></div>'+
 '<small class="balanceExplain">Số dư tính từ số dư đầu ví và các giao dịch thu/chi đã ghi nhận; chuyển tiền nội bộ không tính là thu hoặc chi. Ngân sách tổng hợp theo từng tháng trong kỳ.</small></section>';
}
function report(vt){
 const year=Number(month.slice(0,4)),m=Number(month.slice(5)),q=Math.ceil(m/3);
 const items=vt.filter(t=>!t.transfer_group_id&&(period==="month"?t.occurred_on?.startsWith(month):t.occurred_on?.startsWith(year+"-")&&(period==="year"||Math.ceil(Number(t.occurred_on.slice(5,7))/3)===q)));
 const income=sum(items,"income"),expense=sum(items,"expense");
 const currentBalance=visibleWallets().reduce((n,w)=>n+Number(w.opening_balance||0),0)+sum(vt,"income")-sum(vt,"expense");
 const periodStart=period==="month"?month+"-01":period==="quarter"?year+"-"+String((q-1)*3+1).padStart(2,"0")+"-01":year+"-01-01";
 const periodEnd=period==="month"?new Date(year,m,1).toISOString().slice(0,10):period==="quarter"?new Date(year,q*3,1).toISOString().slice(0,10):(year+1)+"-01-01";
 const memberStats=members.map(member=>{
  const memberItems=items.filter(t=>(t.performed_by_user_id||t.created_by)===member.user_id);
  return {id:member.user_id,name:member.display_name||"Thành viên",items:memberItems,income:sum(memberItems,"income"),expense:sum(memberItems,"expense")};
 });
 const unassigned=items.filter(t=>!members.some(member=>member.user_id===(t.performed_by_user_id||t.created_by)));
 if(unassigned.length)memberStats.push({id:"unknown",name:"Không xác định",items:unassigned,income:sum(unassigned,"income"),expense:sum(unassigned,"expense")});
 const memberRows=memberStats.map((member,index)=>`<details class="memberReportRow"><summary><span class="memberReportName"><i>${esc((member.name||"T").slice(0,1).toUpperCase())}</i><b>${esc(member.name)}</b><small>${member.items.length} giao dịch</small></span><span class="memberReportTotals"><b class="positive">+${money(member.income)}</b><b class="negative">−${money(member.expense)}</b></span></summary><div class="memberReportDetail">${member.items.length?member.items.map(txRow).join(""):empty("Chưa có giao dịch trong kỳ này.")}</div></details>`).join("");
 const opening=visibleWallets().reduce((n,w)=>n+Number(w.opening_balance||0),0)+sum(vt.filter(t=>t.occurred_on&&t.occurred_on<periodStart),"income")-sum(vt.filter(t=>t.occurred_on&&t.occurred_on<periodStart),"expense");
 const closing=opening+income-expense;
 const monthKeys=[];for(let d=new Date(periodStart+"T00:00:00");d.toISOString().slice(0,10)<periodEnd;d.setMonth(d.getMonth()+1))monthKeys.push(d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0"));
 const periodBudgets=budgets.filter(b=>b.scope===scope&&(scope==="family"||b.user_id===session.user.id)&&monthKeys.includes(String(b.month||"").slice(0,7)));
 const budgetTotal=monthKeys.reduce((total,key)=>{const rows=periodBudgets.filter(b=>String(b.month||"").startsWith(key)),overall=rows.find(b=>!b.category_id);return total+(overall?Number(overall.limit_amount||0):rows.reduce((n,b)=>n+Number(b.limit_amount||0),0))},0);
 const summary={income,expense,opening,closing,budget:budgetTotal,savingRate:income?Math.round((income-expense)/income*100):null};
 const periodLabel=period==="month"?periodText(month):period==="quarter"?"Quý "+q+"/"+year:"Năm "+year;
 $("page").innerHTML=`<div class="segments period">${["month","quarter","year"].map((v,i)=>`<button data-period="${v}" class="${v===period?"on":""}">${["Tháng","Quý","Năm"][i]}</button>`).join("")}</div>
 <div class="reportExportActions"><button type="button" class="secondary" id="exportReportXlsx">Xuất Excel</button><button type="button" class="secondary" id="printReport">Xuất PDF / In</button></div>
 ${sums(income,expense)}<div class="net"><b>Thu trừ chi</b><strong>${money(income-expense)}</strong></div>
 ${panel("Thu / Chi theo thành viên",`<div class="memberReportLegend"><span>Thành viên</span><span>Thu / Chi</span></div>${memberRows||empty("Chưa có thành viên.")}`)}
 ${panel("Chi tiêu theo danh mục",breakdown(items))}
 ${wealthOverview(visibleWallets(),vt)}
 ${reportPeriodSummary(vt,items,year,periodStart,periodEnd)}
 ${spendingInsights(vt)}
 ${cashflowForecast(vt,currentBalance)}`;

 $("exportReportXlsx").onclick=()=>{
  try{
   const walletNames=new Map(visibleWallets().map(w=>[w.id,w.name]));
   const rows=items.map(t=>({...t,category:catName(t.category_id),wallet:walletNames.get(t.wallet_id)||"",created_by_name:creatorName(t.created_by),performed_by_name:performerName(t)}));
   const blob=makeXlsx(rows,scope==="family"?"Sổ chung":"Sổ riêng",periodLabel,summary);
   const a=document.createElement("a");a.download="gia-dinh-cherry-bao-cao-"+period+"-"+(period==="month"?month:year)+".xlsx";a.href=URL.createObjectURL(blob);a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  }catch(e){msg(e.message||"Không thể tạo tệp Excel.",true)}
 };
 $("printReport").onclick=()=>window.print();
 root.querySelectorAll("[data-period]").forEach(b=>b.onclick=()=>{period=b.dataset.period;appView()});
 root.querySelectorAll("[data-month]").forEach(b=>b.onclick=()=>{month=b.dataset.month;period="month";appView()});
}
function familyPage(){
 const title=`<div class="familyHead">${avatar("family","familyPhoto")}<h2>${esc(family.name)}</h2><small>${members.length} thành viên · Vai trò: ${roleLabel(myRole())}</small></div>`;
 const row=(id,icon,label)=>`<button class="action" id="${id}">${I(icon)}${label}${I("ChevronRight",18)}</button>`;
 if(tab==="members"){
  $("page").innerHTML=title+`<section class="panel memberList">${members.map((m,i)=>`<div class="member"><div class="glyph ${["green","pink","orange","blue"][i%4]}">${photoTag(picture("person",m.user_id))||esc((m.display_name||"T").charAt(0).toUpperCase())}</div><div class="memberDetails"><b>${esc(m.display_name||"Thành viên")}</b><small>${roleLabel(m.role)}</small></div>${owner()&&m.role!=="owner"?`<select class="memberRole" aria-label="Vai trò thành viên" data-member-role="${esc(m.user_id)}" data-original-role="${esc(m.role)}"><option value="admin" ${m.role==="admin"?"selected":""}>Quản trị viên</option><option value="member" ${m.role==="member"?"selected":""}>Thành viên</option><option value="viewer" ${m.role==="viewer"?"selected":""}>Chỉ xem</option></select><button type="button" class="link memberRoleSave" id="saveMember-${esc(m.user_id)}" data-save-member="${esc(m.user_id)}" disabled>Lưu</button><button class="link danger" data-remove-member="${esc(m.user_id)}">Gỡ</button>`:""}</div>`).join("")}</section>${owner()?btn("Thêm thành viên","UserPlus","invite"):""}`;
  if(owner())$("invite").onclick=()=>openModal("invite");
  root.querySelectorAll("[data-member-role]").forEach(sel=>sel.onchange=()=>{const saveBtn=root.querySelector('[data-save-member="'+sel.dataset.memberRole+'"]');if(saveBtn)saveBtn.disabled=sel.value===sel.dataset.originalRole;});
  root.querySelectorAll("[data-save-member]").forEach(b=>b.onclick=()=>run(b.id,async()=>{const sel=root.querySelector('[data-member-role="'+b.dataset.saveMember+'"]');if(!sel)return;const selectedRole=sel.value;const updated=await check(db.from("family_members").update({role:selectedRole}).eq("family_id",family.id).eq("user_id",sel.dataset.memberRole).select("id"));if(!updated?.length)throw Error("Không thể cập nhật vai trò. Máy chủ không xác nhận thay đổi.");await load();msg("Đã lưu vai trò thành viên thành công.")}));
  root.querySelectorAll("[data-remove-member]").forEach(b=>b.onclick=async()=>{if(!await appConfirm({title:"Gỡ thành viên?",message:"Bạn có chắc muốn gỡ thành viên này khỏi gia đình?",confirmText:"Gỡ thành viên",danger:true}))return;run("removeMember",async()=>{const removed=await check(db.from("family_members").delete().eq("family_id",family.id).eq("user_id",b.dataset.removeMember).select("id"));if(!removed?.length)throw Error("Không thể gỡ thành viên. Máy chủ không xác nhận thay đổi.");await load();msg("Đã gỡ thành viên khỏi gia đình.")})});
 }else{
  $("page").innerHTML=title+`<section class="panel actions">${row("info","House","Thông tin gia đình")}${owner()?row("familyAvatar","Pencil","Đổi ảnh gia đình"):""}${row("personalAvatar","UserRound","Đổi ảnh cá nhân")}${row("reminder","BellRing","Nhắc nhập chi tiêu lúc 21:00")}${owner()?row("invite","QrCode","Mã mời tham gia"):""}${row("members","UsersRound","Thành viên và vai trò")}${row("sync","Cloud","Đồng bộ dữ liệu")}${owner()?row("backup","ShieldCheck","Sao lưu và phục hồi dữ liệu"):""}${row("install","Smartphone","Cài đặt ứng dụng")}${row("account","UserRound","Tài khoản của tôi")}</section>`;
  if(owner())$("invite").onclick=()=>openModal("invite");$("members").onclick=()=>go("members");if(owner())$("familyAvatar").onclick=()=>openModal("photo","family");$("personalAvatar").onclick=()=>openModal("photo","person");
  for(const id of ["reminder","info","sync","install","account"])$(id).onclick=()=>openModal(id);if(owner())$("backup").onclick=()=>openModal("backup");
 }
}
function logout(){
 if($("logoutDialog")||!session)return;
 root.insertAdjacentHTML("beforeend",`<dialog id="logoutDialog" aria-labelledby="logoutTitle" aria-describedby="logoutText">
 <h2 id="logoutTitle">Đăng xuất?</h2>
 <p id="logoutText">Bạn sẽ đăng xuất khỏi Gia Đình Cherry trên thiết bị này. Các thiết bị khác vẫn đăng nhập.</p>
 <div class="logoutActions"><button class="secondary" id="keepSession" autofocus>Ở lại</button>${btn("Đăng xuất","LogOut","confirmLogout")}</div>
 <div id="logoutStatus" role="status"></div></dialog>`);
 const modal=$("logoutDialog"),cancel=$("keepSession"),submit=$("confirmLogout"),status=$("logoutStatus");
 modal.onclose=()=>modal.remove();
 modal.oncancel=e=>{if(submit.disabled)e.preventDefault()};
 cancel.onclick=()=>modal.close();
 submit.onclick=async()=>{
  if(submit.disabled)return;
  submit.disabled=cancel.disabled=true;status.className="notice";status.textContent="Đang đăng xuất…";
  try{if(typeof navigator!=="undefined")await disablePush(db,session.user.id);await check(db.auth.signOut({scope:"local"}))}
  catch{
   if(!session)return;
   status.className="notice error";status.textContent="Chưa thể đăng xuất. Vui lòng thử lại.";
   submit.disabled=cancel.disabled=false;
  }
 };
 modal.showModal();
}
const options=items=>items.map(c=>`<option value="${esc(c.id)}">${esc(c.name)}</option>`).join("");
const categoryOptions=items=>options([...items].sort((a,b)=>(a.name==="Khác")-(b.name==="Khác")));
function appConfirm({title="Xác nhận",message,confirmText="Đồng ý",danger=false}={}){
 return new Promise(resolve=>{
  if($("appConfirmDialog"))$("appConfirmDialog").remove();
  const dialog=document.createElement("dialog");
  dialog.id="appConfirmDialog";dialog.className="appConfirmDialog";
  dialog.innerHTML='<div class="appConfirmIcon">'+I(danger?"Trash2":"CircleHelp",24)+'</div><h2>'+esc(title)+'</h2><p>'+esc(message||"Bạn có chắc chắn muốn tiếp tục?")+'</p><div class="appConfirmActions"><button type="button" class="secondary" id="appConfirmCancel">Hủy</button><button type="button" class="'+(danger?"danger":"primary")+'" id="appConfirmOk">'+esc(confirmText)+'</button></div>';
  root.appendChild(dialog);let settled=false;
  const finish=value=>{if(settled)return;settled=true;dialog.close();dialog.remove();resolve(value)};
  dialog.querySelector("#appConfirmCancel").onclick=()=>finish(false);
  dialog.querySelector("#appConfirmOk").onclick=()=>finish(true);
  dialog.oncancel=e=>{e.preventDefault();finish(false)};
  dialog.showModal();
 });
}
async function deleteTransaction(record){
 if(!(owner()||record.created_by===session.user.id))return;
 if(!await appConfirm({title:"Xóa giao dịch?",message:"Bạn có chắc muốn xóa khoản giao dịch này? Thao tác này không thể hoàn tác.",confirmText:"Xóa",danger:true}))return;
 run("deleteTx_"+record.id,async()=>{
  const removed=await check(db.from("transactions").delete().eq("id",record.id).eq("family_id",family.id).select("id"));
  if(!removed?.length)throw Error("Không thể xóa giao dịch. Bạn có thể không có quyền xóa.");
  await load();
 });
}

async function syncBudgetNotifications(items){
 const alerts=currentBudgets().map(b=>({budget:b,stats:budgetStats(b,items)})).filter(x=>x.stats.pct>=80);
 for(const x of alerts){
  const pct=x.stats.pct,over=pct>=100;
  const {error}=await db.from("cherry_notifications").upsert({
   family_id:family.id,user_id:session.user.id,type:"budget",
   title:over?"Đã vượt ngân sách":"Ngân sách sắp chạm hạn mức",
   body:x.stats.name+": "+money(x.stats.used)+" / "+money(x.stats.limit)+" ("+pct+"%).",
   target:"budgets",dedupe_key:"budget-"+month+"-"+scope+"-"+x.budget.id+"-"+(over?"100":"80")
  },{onConflict:"user_id,dedupe_key",ignoreDuplicates:true});
  if(error)throw error;
 }
 if(alerts.length){
  notifications=await check(db.from("cherry_notifications").select("*").eq("family_id",family.id).eq("user_id",session.user.id).order("created_at",{ascending:false}).limit(100));
  updateBellCount();
 }
}
function notificationCenter(body,modal){
 let filter="all";
 const render=()=>{
  const rows=notifications.filter(n=>filter==="all"||(filter==="unread"&&!n.read_at)||(filter==="read"&&n.read_at));
  const unread=notifications.filter(n=>!n.read_at).length;
  body.innerHTML='<div class="notificationTools"><div class="segments"><button type="button" data-nfilter="all" class="'+(filter==="all"?"on":"")+'">Tất cả</button><button type="button" data-nfilter="unread" class="'+(filter==="unread"?"on":"")+'">Chưa đọc ('+unread+')</button><button type="button" data-nfilter="read" class="'+(filter==="read"?"on":"")+'">Đã đọc</button></div><button type="button" class="link" id="readAll" '+(unread?"":"disabled")+'>Đọc tất cả</button></div>'+
   (rows.map(n=>'<button type="button" class="notificationItem '+(n.read_at?"isRead":"isUnread")+'" data-notification-id="'+esc(n.id)+'"><span class="notificationIcon">'+I(n.type==="reminder"?"BellRing":n.type==="budget"?"ChartNoAxesCombined":n.type==="transaction"?"ArrowLeftRight":n.type==="bill"?"CalendarDays":"Info",20)+'</span><span class="notificationCopy"><b>'+esc(n.title)+'</b><span>'+esc(n.body)+'</span><small>'+new Date(n.created_at).toLocaleString("vi-VN",{dateStyle:"short",timeStyle:"short"})+'</small></span>'+(n.read_at?"":'<i class="unreadDot"></i>')+'</button>').join("")||empty(filter==="unread"?"Bạn đã đọc hết thông báo.":"Chưa có thông báo nào."))+
   "";
  body.querySelectorAll("[data-nfilter]").forEach(b=>b.onclick=()=>{filter=b.dataset.nfilter;render()});
  $("readAll").onclick=async()=>{
   const ids=notifications.filter(n=>!n.read_at).map(n=>n.id);if(!ids.length)return;
   $("readAll").disabled=true;
   try{const at=new Date().toISOString();await check(db.from("cherry_notifications").update({read_at:at}).in("id",ids).eq("user_id",session.user.id));notifications=notifications.map(n=>n.read_at?n:{...n,read_at:at});updateBellCount();render()}
   catch(e){msg(e.message||"Chưa thể đánh dấu đã đọc.",true);$("readAll").disabled=false}
  };
  body.querySelectorAll("[data-notification-id]").forEach(b=>b.onclick=async()=>{
   const n=notifications.find(x=>x.id===b.dataset.notificationId);if(!n)return;
   if(!n.read_at){try{const at=new Date().toISOString();await check(db.from("cherry_notifications").update({read_at:at}).eq("id",n.id).eq("user_id",session.user.id));n.read_at=at;updateBellCount();render()}catch(e){msg(e.message||"Chưa thể cập nhật trạng thái.",true);return}}
   if(n.target==="expense"){modal.close();modal.remove();openModal("tx")}else if(["transactions","bills","calendar"].includes(n.target)){modal.close();modal.remove();go(n.target)}
  });
 };
 render();
}
function openModal(type,record=null){
 const writeTypes=["tx","editTx","transactionActions","transfer","wallet","budget","debt","debtRepay","installment","installmentEdit","installmentPay","installmentActions","debtActions","billActions","goalActions","assetActions","financeEdit","bill","billPay","goal","goalEntry","asset","assetEdit","event"];
 if(writeTypes.includes(type)&&!canWrite()){alert("Tài khoản của bạn chỉ có quyền xem. Hãy liên hệ chủ gia đình để thay đổi quyền.");return;}
 const title={photo:record==="family"?"Ảnh gia đình":"Ảnh cá nhân",reminder:"Nhắc nhập chi tiêu",transfer:"Chuyển tiền giữa các ví",tx:"Thêm giao dịch",editTx:"Sửa giao dịch",transactionActions:"Quản lý giao dịch",installmentActions:"Quản lý khoản trả góp",debtActions:"Quản lý công nợ",billActions:"Quản lý hóa đơn",goalActions:"Quản lý mục tiêu tiết kiệm",assetActions:"Quản lý tài sản",financeEdit:"Chỉnh sửa thông tin",wallet:"Thêm ví",budget:record?"Sửa ngân sách":"Đặt ngân sách",invite:"Mời thành viên",alerts:"Thông báo",info:"Thông tin gia đình",sync:"Đồng bộ dữ liệu",install:"Cài đặt ứng dụng",account:"Tài khoản của tôi",backup:"Sao lưu và phục hồi dữ liệu",details:"Chi tiết ví",debt:"Thêm khoản công nợ",debtRepay:"Ghi nhận thanh toán",installment:"Thêm khoản trả góp",installmentEdit:"Sửa khoản trả góp",installmentPay:"Thanh toán kỳ trả góp",bill:"Thêm hóa đơn định kỳ",billPay:"Ghi nhận thanh toán hóa đơn",goal:"Tạo mục tiêu tiết kiệm",goalEntry:"Ghi nhận góp/rút quỹ",event:"Thêm sự kiện / công việc"}[type];
 root.insertAdjacentHTML("beforeend",`<dialog aria-labelledby="modalTitle" id="modal"><div class="bar"><h2 id="modalTitle">${title}</h2><button class="round" id="close" aria-label="Đóng">${I("X")}</button></div><div id="modalBody"></div>${notice}</dialog>`);
 const modal=$("modal"),body=$("modalBody");if(type==="info")modal.classList.add("familyInfoDialog");
 $("close").onclick=()=>modal.close();
 modal.onclose=()=>modal.remove();
 modal.onclick=e=>{if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()}};
 const save=(label,action)=>{
  body.innerHTML='<form id="entry">'+body.innerHTML+btn(label,"Check","save")+'</form>';
  $("entry").onsubmit=e=>{e.preventDefault();run("save",async()=>{await action();modal.close();await load()})};
 };
 const base={family_id:family.id,created_by:session.user.id};
 const scoped={...base,scope,user_id:scope==="personal"?session.user.id:null};
 const amount=(label,value="")=>field(label,'<input type="number" inputmode="numeric" id="amount" required min="1" step="1" placeholder="0" value="'+esc(value)+'">');
 const list=visibleTx().filter(t=>t.occurred_on?.startsWith(month));
 const expenseCats=cats.filter(c=>c.kind==="expense");
 if(["debtActions","billActions","goalActions","assetActions"].includes(type)){
  const kind=type.replace("Actions",""),label={debt:"khoản công nợ",bill:"hóa đơn",goal:"mục tiêu tiết kiệm",asset:"tài sản"}[kind];
  body.innerHTML=`<p><b>${esc(record.person_name||record.title||record.name)}</b></p><p>${label} · <b>${money(record.remaining_amount??record.amount??record.current_amount??record.current_value)}</b></p><div class="transactionMenu"><button type="button" class="link" id="editFinanceItem">Sửa ${label}</button><button type="button" class="link danger" id="deleteFinanceItem">Xóa ${label}</button></div>`;
  $("editFinanceItem").onclick=()=>{modal.close();modal.remove();if(kind==="asset")openModal("assetEdit",record);else openModal("financeEdit",{kind,...record})};
  $("deleteFinanceItem").onclick=async()=>{
   if(!await appConfirm({title:"Xóa "+label+"?",message:"Bạn có chắc muốn xóa "+label+" này? Thao tác không thể hoàn tác.",confirmText:"Xóa",danger:true}))return;
   modal.close();modal.remove();
   run("deleteFinanceItem",async()=>{
    const table={debt:"debts",bill:"recurring_bills",goal:"savings_goals",asset:"family_assets"}[kind];
    const removed=await check(db.from(table).delete().eq("id",record.id).eq("family_id",family.id).select("id"));
    if(!removed?.length)throw Error("Không thể xóa. Máy chủ không xác nhận thay đổi.");
    await load();msg("Đã xóa "+label+" thành công.");
   });
  };
 }else if(type==="financeEdit"){
  const r=record,kind=r.kind;
  if(kind==="debt")body.innerHTML=field("Tên người liên quan",'<input id="editName" required maxlength="100" value="'+esc(r.person_name)+'">')+amount("Số tiền ban đầu (đ)",r.amount)+field("Ngày hẹn thanh toán",'<input type="date" id="editDate" value="'+esc(r.due_date||"")+'">')+field("Ghi chú",'<input id="editNote" maxlength="300" value="'+esc(r.note||"")+'">');
  else if(kind==="bill")body.innerHTML=field("Tên hóa đơn",'<input id="editName" required maxlength="120" value="'+esc(r.title)+'">')+field("Nhà cung cấp",'<input id="editPayee" maxlength="120" value="'+esc(r.payee||"")+'">')+amount("Số tiền (đ)",r.amount)+field("Chu kỳ",'<select id="editFrequency"><option value="monthly">Hàng tháng</option><option value="quarterly">Hàng quý</option><option value="yearly">Hàng năm</option></select>')+field("Ngày đến hạn",'<input type="date" id="editDate" required value="'+esc(r.next_due_date)+'">')+field("Ghi chú",'<input id="editNote" maxlength="250" value="'+esc(r.note||"")+'">');
  else if(kind==="goal")body.innerHTML=field("Tên mục tiêu",'<input id="editName" required maxlength="120" value="'+esc(r.title)+'">')+amount("Số tiền mục tiêu (đ)",r.target_amount)+field("Ngày dự kiến",'<input type="date" id="editDate" value="'+esc(r.target_date||"")+'">')+field("Ghi chú",'<input id="editNote" maxlength="250" value="'+esc(r.note||"")+'">');
  if(kind==="bill")$("editFrequency").value=r.frequency||"monthly";
  save("Lưu thay đổi",async()=>{
   const name=$("editName").value.trim(),a=Number($("amount").value);if(!name||a<=0)throw Error("Vui lòng kiểm tra tên và số tiền.");
   let table,data;
   if(kind==="debt"){table="debts";data={person_name:name,amount:a,remaining_amount:Math.max(0,a-(Number(r.amount)-Number(r.remaining_amount))),due_date:$("editDate").value||null,note:$("editNote").value.trim()}}
   else if(kind==="bill"){table="recurring_bills";data={title:name,payee:$("editPayee").value.trim(),amount:a,frequency:$("editFrequency").value,next_due_date:$("editDate").value,note:$("editNote").value.trim()}}
   else{table="savings_goals";data={title:name,target_amount:a,target_date:$("editDate").value||null,note:$("editNote").value.trim()}}
   await check(db.from(table).update(data).eq("id",r.id).eq("family_id",family.id));
  });
 }else if(type==="installmentActions"){
  const remainingAmount=Number(record.monthly_amount)*(Number(record.total_installments)-Number(record.paid_installments));
  body.innerHTML=`<p><b>${esc(record.title)}</b></p><p>Khoản trả góp · ${money(remainingAmount)}</p><div class="transactionMenu"><button type="button" class="link" id="editSelectedInstallment">Sửa khoản trả góp</button><button type="button" class="link danger" id="deleteSelectedInstallment">Xóa khoản trả góp</button></div>`;
  $("editSelectedInstallment").onclick=()=>{modal.close();modal.remove();openModal("installmentEdit",record)};
  $("deleteSelectedInstallment").onclick=async()=>{if(!await appConfirm({title:"Xóa khoản trả góp?",message:"Xóa khoản trả góp “"+record.title+"”? Lịch sử thanh toán của khoản này cũng sẽ bị xóa. Thao tác không thể hoàn tác.",confirmText:"Xóa khoản",danger:true}))return;modal.close();modal.remove();run("deleteInstallment_"+record.id,async()=>{const removed=await check(db.from("installment_plans").delete().eq("id",record.id).eq("family_id",family.id).select("id"));if(!removed?.length)throw Error("Không thể xóa khoản trả góp. Hãy kiểm tra quyền quản trị.");await load()})};
 }else if(type==="transactionActions"){
  body.innerHTML=`<p><b>${esc(record.note||catName(record.category_id))}</b></p><p>${record.kind==="income"?"Khoản thu":"Khoản chi"} · ${money(record.amount)}</p>
  <div class="transactionMenu"><button type="button" class="link" id="editSelectedTx">Sửa giao dịch</button><button type="button" class="link danger" id="deleteSelectedTx">Xóa giao dịch</button></div>`;
  $("editSelectedTx").onclick=()=>{modal.close();modal.remove();openModal("editTx",record)};
  $("deleteSelectedTx").onclick=()=>{modal.close();modal.remove();deleteTransaction(record)};
 }else if(type==="photo")photoEditor(body,record);
 else if(type==="reminder")reminderSettings(body);
 else if(type==="tx"){
  const vw=visibleWallets();
  body.innerHTML=`<div class="segments"><button type="button" id="expense" class="on">${I("ArrowUp",17)}Chi tiền</button><button type="button" id="income">${I("ArrowDown",17)}Thu tiền</button></div>
  ${amount("Số tiền (đ)")}${field("Danh mục",'<select id="category"></select>')}
  ${field("Người thực tế chi / nhận",'<select id="performedBy">'+members.map(m=>'<option value="'+esc(m.user_id)+'">'+esc(m.display_name||"Thành viên")+'</option>').join("")+'</select>')}
  ${field(scope==="family"?"Ví chung":"Ví riêng",'<select id="wallet" required>'+(vw.length===1?"":'<option value="">Chọn ví</option>')+options(vw)+'</select>')}
  ${field("Ngày giao dịch",'<input type="date" id="date" required value="'+today()+'">')}${field("Ghi chú",'<input id="note" placeholder="Nhập ghi chú (tùy chọn)">')}`;
  let kind="expense";$("performedBy").value=session.user.id;
  save("Lưu giao dịch",async()=>{
   const occurred_on=$("date").value;
   await check(db.from("transactions").insert({...scoped,wallet_id:$("wallet").value,category_id:$("category").value||null,performed_by_user_id:$("performedBy").value,kind,amount:Number($("amount").value),note:$("note").value,occurred_on}));
   if(kind==="expense"&&occurred_on===today()&&reminderPref()!=="off"&&!$("dailyReminder")?.hidden)setReminder(occurred_on);
   month=occurred_on.slice(0,7);if(names[tab])tab="transactions";
  });
  const choose=k=>{kind=k;$("expense").classList.toggle("on",k==="expense");$("income").classList.toggle("on",k==="income");$("category").innerHTML='<option value="">Không phân loại</option>'+categoryOptions(cats.filter(c=>c.kind===k))};
  $("income").onclick=()=>choose("income");$("expense").onclick=()=>choose("expense");choose("expense");
  const voiceButton=document.createElement("button");
  voiceButton.type="button";voiceButton.className="secondary";voiceButton.id="voiceEntry";
  voiceButton.textContent="🎙️ Nhập bằng giọng nói";
  $("note").parentElement.after(voiceButton);
  const receiptWrap=document.createElement("section");
  receiptWrap.className="receiptAssist";
  receiptWrap.innerHTML='<div class="receiptHeading"><span class="receiptIcon">▧</span><div><b>Hóa đơn / chứng từ</b><small>Chụp ảnh mới hoặc chọn ảnh có sẵn trong điện thoại</small></div></div><div class="receiptChoices"><button type="button" class="receiptChoice" id="captureReceiptBtn"><span class="receiptChoiceIcon">📷</span><span><b>Chụp hóa đơn</b><small>Dùng máy ảnh</small></span><span class="receiptArrow">›</span></button><button type="button" class="receiptChoice" id="chooseReceiptBtn"><span class="receiptChoiceIcon">▧</span><span><b>Chọn ảnh</b><small>Từ thư viện ảnh</small></span><span class="receiptArrow">›</span></button></div><input id="receiptCameraFile" type="file" accept="image/jpeg,image/png,image/webp" capture="environment" hidden><input id="receiptGalleryFile" type="file" accept="image/jpeg,image/png,image/webp" hidden><div id="receiptPreview" class="receiptPreview" hidden></div><div id="receiptStatus" class="receiptStatus" role="status" aria-live="polite"></div><button type="button" class="primary receiptReadBtn" id="readReceiptBtn" disabled>✦ Đọc thông tin hóa đơn</button>';
  voiceButton.after(receiptWrap);
  const cameraFile=$("receiptCameraFile"),galleryFile=$("receiptGalleryFile"),receiptBtn=$("readReceiptBtn");
  let receiptObjectUrl="";
  $("captureReceiptBtn").onclick=()=>cameraFile.click();
  $("chooseReceiptBtn").onclick=()=>galleryFile.click();
  const setReceiptFile=file=>{
   receiptBtn.disabled=!file;
   $("receiptStatus").textContent="";
   const preview=$("receiptPreview");
   if(receiptObjectUrl){URL.revokeObjectURL(receiptObjectUrl);receiptObjectUrl="";}
   if(!file){preview.hidden=true;preview.innerHTML="";return;}
   receiptObjectUrl=URL.createObjectURL(file);
   preview.hidden=false;
   preview.innerHTML='<img alt="Xem trước hóa đơn"><div class="receiptPreviewInfo"><b></b><small>Ảnh đã sẵn sàng để đọc</small></div><button type="button" class="receiptClear" aria-label="Bỏ ảnh đã chọn">×</button>';
   preview.querySelector("img").src=receiptObjectUrl;
   preview.querySelector(".receiptPreviewInfo b").textContent=file.name;
   preview.querySelector(".receiptClear").onclick=()=>{cameraFile.value="";galleryFile.value="";setReceiptFile(null)};
  };
  cameraFile.onchange=()=>{galleryFile.value="";setReceiptFile(cameraFile.files?.[0]||null)};
  galleryFile.onchange=()=>{cameraFile.value="";setReceiptFile(galleryFile.files?.[0]||null)};
  receiptBtn.onclick=()=>run("readReceiptBtn",async()=>{
   const file=cameraFile.files?.[0]||galleryFile.files?.[0];if(!file)throw Error("Bạn hãy chụp hoặc chọn ảnh hóa đơn trước.");
   const result=await readReceipt(file,{onStatus:s=>{$("receiptStatus").textContent=s}});
   $("note").value=result.text.slice(0,500);
   if(result.amount)$("amount").value=String(result.amount);
   $("receiptStatus").textContent=result.amount
    ?"Đã đọc hóa đơn và nhận diện tổng thanh toán "+money(result.amount)+". Hãy kiểm tra lại trước khi lưu."
    :"Đã đọc nội dung nhưng chưa xác định chắc chắn tổng thanh toán. Bạn nhập số tiền thủ công nhé.";
  });
  attachVoiceInput({onResult:transcript=>{
   const parsed=parseSpokenTransaction(transcript);
   if(parsed.kind)choose(parsed.kind);
   if(parsed.amount)$("amount").value=String(parsed.amount);
   $("note").value=transcript;
   const match=cats.find(c=>c.kind===(parsed.kind||kind)&&transcript.toLocaleLowerCase("vi").includes(c.name.toLocaleLowerCase("vi")));
   if(match)$("category").value=match.id;
   msg("Đã nhận: "+transcript+" · Hãy kiểm tra số tiền, loại giao dịch và danh mục trước khi lưu.");
  }});
  if(!vw.length){$("save").disabled=true;body.insertAdjacentHTML("beforeend",btn("Tạo ví trước","Wallet","firstWallet","secondary"));$("firstWallet").onclick=()=>{modal.close();modal.remove();openModal("wallet")}}
 }else if(type==="editTx"){
  const vw=visibleWallets();
  if(!(owner()||record.created_by===session.user.id))throw Error("Bạn không có quyền sửa giao dịch này.");
  body.innerHTML=`<div class="segments"><button type="button" id="expense" class="${record.kind==="expense"?"on":""}">${I("ArrowUp",17)}Chi tiền</button><button type="button" id="income" class="${record.kind==="income"?"on":""}">${I("ArrowDown",17)}Thu tiền</button></div>
  ${amount("Số tiền (đ)",record.amount)}${field("Danh mục",'<select id="category"></select>')}
  ${field("Người thực tế chi / nhận",'<select id="performedBy">'+members.map(m=>'<option value="'+esc(m.user_id)+'">'+esc(m.display_name||"Thành viên")+'</option>').join("")+'</select>')}
  ${field(scope==="family"?"Ví chung":"Ví riêng",'<select id="wallet" required>'+options(vw)+'</select>')}
  ${field("Ngày giao dịch",'<input type="date" id="date" required value="'+esc(record.occurred_on)+'">')}${field("Ghi chú",'<input id="note" placeholder="Nhập ghi chú (tùy chọn)" value="'+esc(record.note||"")+'">')}`;
  let kind=record.kind;
  const choose=k=>{kind=k;$("expense").classList.toggle("on",k==="expense");$("income").classList.toggle("on",k==="income");$("category").innerHTML='<option value="">Không phân loại</option>'+categoryOptions(cats.filter(c=>c.kind===k));};
  choose(kind);$("category").value=record.category_id||"";$("wallet").value=record.wallet_id;$("performedBy").value=record.performed_by_user_id||record.created_by;
  $("income").onclick=()=>choose("income");$("expense").onclick=()=>choose("expense");
  save("Lưu thay đổi",async()=>{
   const occurred_on=$("date").value;
   const updated=await check(db.from("transactions").update({kind,amount:Number($("amount").value),category_id:$("category").value||null,performed_by_user_id:$("performedBy").value,wallet_id:$("wallet").value,occurred_on,note:$("note").value}).eq("id",record.id).eq("family_id",family.id).select("id"));
   if(!updated?.length)throw Error("Không thể sửa giao dịch. Bạn có thể không có quyền chỉnh sửa.");
   month=occurred_on.slice(0,7);tab="transactions";
  });
 }else if(type==="transfer"){
  const vw=visibleWallets();
  if(vw.length<2)throw Error("Cần ít nhất hai ví trong cùng một sổ để chuyển tiền.");
  body.innerHTML="<p>Chuyển tiền chỉ áp dụng giữa các ví thuộc "+(scope==="family"?"Sổ chung":"Sổ riêng")+"; không tính vào tổng thu và tổng chi.</p>"+
   field("Từ ví",'<select id="fromWallet" required>'+options(vw)+'</select>')+
   field("Đến ví",'<select id="toWallet" required>'+options(vw)+'</select>')+
   amount("Số tiền chuyển (đ)")+
   field("Ngày chuyển",'<input type="date" id="date" required value="'+today()+'">')+
   field("Ghi chú",'<input id="note" placeholder="Ví dụ: Nộp tiền vào tài khoản ngân hàng">');
  $("fromWallet").value=vw[0].id;$("toWallet").value=vw[1].id;
  save("Xác nhận chuyển tiền",async()=>{
   const from=$("fromWallet").value,to=$("toWallet").value;
   if(!from||!to||from===to)throw Error("Hãy chọn hai ví khác nhau.");
   const result=await check(db.rpc("create_wallet_transfer",{p_family_id:family.id,p_from_wallet_id:from,p_to_wallet_id:to,p_amount:Number($("amount").value),p_occurred_on:$("date").value,p_note:$("note").value}));
   if(!result)throw Error("Chưa tạo được giao dịch chuyển tiền.");
   month=$("date").value.slice(0,7);tab="wallets";
  });
 }else if(type==="wallet"){
  body.innerHTML=field("Tên ví",'<input id="walletName" required placeholder="Tiền mặt, ngân hàng…">')+field("Phạm vi",'<select id="walletScope"><option value="family">Ví chung gia đình</option><option value="personal">Ví cá nhân của tôi</option></select>');
  save("Tạo ví",async()=>{
   const name=$("walletName").value.trim(),sc=$("walletScope").value;if(!name)throw Error("Vui lòng nhập tên ví.");
   await check(db.from("wallets").insert({...base,name,scope:sc,owner_user_id:sc==="personal"?session.user.id:null}));scope=sc;tab="wallets";
  });$("walletScope").value=scope;
 }else if(type==="budget"){
  body.innerHTML=`<p>${periodText(month)} · ${scope==="family"?"Sổ chung":"Sổ riêng"}</p>`+field("Danh mục",'<select id="category"><option value="">Tổng chi tiêu</option>'+categoryOptions(expenseCats)+'</select>')+amount("Hạn mức (đ)",record?.limit_amount);
  save("Lưu ngân sách",async()=>{
   const limit_amount=Number($("amount").value),category_id=$("category").value||null;
   if(record){
    const changes=await check(db.from("budgets").update({limit_amount}).eq("id",record.id).eq("family_id",family.id).select("id"));
    if(!changes?.length)throw Error("Bạn không có quyền sửa hạn mức này.");
   }else{
    if(currentBudgets().some(b=>(b.category_id||null)===category_id))throw Error("Đã có hạn mức này. Hãy sửa ngân sách hiện có.");
    await check(db.from("budgets").insert({...scoped,category_id,month:month+"-01",limit_amount}));
   }
  });
  if(record){$("category").value=record.category_id||"";$("category").disabled=true}
  }else if(type==="debt"){
   body.innerHTML=field("Loại công nợ",'<select id="direction"><option value="lent">Cho người khác vay (phải thu)</option><option value="borrowed">Vay người khác (phải trả)</option></select>')+
    field("Tên người liên quan",'<input id="person" required maxlength="100" placeholder="Tên người / đơn vị">')+
    amount("Số tiền ban đầu (đ)")+
    field("Ngày hẹn thanh toán",'<input type="date" id="dueDate">')+
    field("Ghi chú",'<input id="debtNote" maxlength="300" placeholder="Nội dung khoản vay (không bắt buộc)">');
   save("Lưu khoản công nợ",async()=>{
    const n=$("person").value.trim(),a=Number($("amount").value);if(!n||a<=0)throw Error("Vui lòng nhập người liên quan và số tiền hợp lệ.");
    await check(db.from("debts").insert({...scoped,direction:$("direction").value,person_name:n,amount:a,remaining_amount:a,due_date:$("dueDate").value||null,note:$("debtNote").value.trim(),status:"open"}));
   });
  }else if(type==="debtRepay"){
   const history=paymentsFor(record.id);
   body.innerHTML=`<p><b>${esc(record.person_name)}</b> · ${record.direction==="lent"?"Khoản phải thu":"Khoản phải trả"}</p><p>Còn lại: <b>${money(record.remaining_amount)}</b></p><h3>Lịch sử thanh toán</h3>${history.length?history.map(p=>`<div class="debtPaymentRow"><span>${p.paid_on.split("-").reverse().join("/")}${p.note?" · "+esc(p.note):""}</span><b>${money(p.amount)}</b></div>`).join(""):empty("Chưa ghi nhận lần thanh toán nào.")}${record.status==="settled"?"":amount("Số tiền thanh toán",record.remaining_amount)+field("Ngày thanh toán",'<input type="date" id="paidDate" required value="'+today()+'">')+field("Ghi chú",'<input id="paymentNote" maxlength="200" placeholder="Nội dung thanh toán (không bắt buộc)">')}`;
   if(record.status!=="settled")save("Lưu lần thanh toán",async()=>{
    const paid=Number($("amount").value);
    if(!Number.isFinite(paid)||paid<=0||paid>Number(record.remaining_amount))throw Error("Số tiền thanh toán phải lớn hơn 0 và không vượt số còn lại.");
    await check(db.rpc("record_debt_payment",{p_family_id:family.id,p_debt_id:record.id,p_amount:paid,p_paid_on:$("paidDate").value,p_note:$("paymentNote").value.trim()}));
   });
    }else if(type==="installment"){
   body.innerHTML=field("Tên khoản trả góp",'<input id="planTitle" required maxlength="120" placeholder="Ví dụ: Trả góp xe máy">')+
    field("Đơn vị / nơi mua",'<input id="provider" maxlength="120" placeholder="Tên cửa hàng hoặc ngân hàng (không bắt buộc)">')+
    amount("Số tiền mỗi kỳ (đ)")+
    field("Tổng số kỳ",'<input id="totalInstallments" type="number" min="1" step="1" required value="12">')+
    field("Ngày bắt đầu / kỳ đầu tiên",'<input id="startDate" type="date" required value="'+today()+'">')+
    field("Ngày đến hạn kỳ tiếp theo",'<input id="nextDueDate" type="date" required value="'+today()+'">')+
    field("Ghi chú",'<input id="planNote" maxlength="250">');
   save("Lưu khoản trả góp",async()=>{
    const n=$("planTitle").value.trim(),amt=Number($("amount").value),count=Number($("totalInstallments").value);
    if(!n||amt<=0||!Number.isInteger(count)||count<1)throw Error("Vui lòng kiểm tra tên khoản, số tiền và tổng số kỳ.");
    await check(db.from("installment_plans").insert({...scoped,title:n,provider:$("provider").value.trim(),principal_amount:amt*count,monthly_amount:amt,total_installments:count,paid_installments:0,start_date:$("startDate").value,next_due_date:$("nextDueDate").value,note:$("planNote").value.trim(),status:"open"}));
   });
  }else if(type==="installmentEdit"){
   const plan=record,paid=Number(plan.paid_installments||0);
   body.innerHTML=field("Tên khoản trả góp",'<input id="planTitle" required maxlength="120" value="'+esc(plan.title)+'">')+
    field("Đơn vị / nơi mua",'<input id="provider" maxlength="120" value="'+esc(plan.provider||"")+'">')+
    amount("Số tiền mỗi kỳ (đ)",plan.monthly_amount)+
    field("Tổng số kỳ",'<input id="totalInstallments" type="number" min="'+Math.max(1,paid)+'" step="1" required value="'+Number(plan.total_installments)+'">')+
    field("Ngày bắt đầu / kỳ đầu tiên",'<input id="startDate" type="date" required value="'+esc(plan.start_date||today())+'">')+
    field("Ngày đến hạn kỳ tiếp theo",'<input id="nextDueDate" type="date" required value="'+esc(plan.next_due_date||today())+'">')+
    field("Ghi chú",'<input id="planNote" maxlength="250" value="'+esc(plan.note||"")+'">')+
    '<p class="muted">Đã thanh toán '+paid+' kỳ. Số kỳ mới không được nhỏ hơn số kỳ đã thanh toán.</p>';
   save("Lưu thay đổi",async()=>{
    const n=$("planTitle").value.trim(),amt=Number($("amount").value),count=Number($("totalInstallments").value);
    if(!n||amt<=0||!Number.isInteger(count)||count<paid||count<1||!$("startDate").value||!$("nextDueDate").value)throw Error("Vui lòng kiểm tra tên, số tiền, số kỳ và ngày hợp lệ.");
    await check(db.from("installment_plans").update({title:n,provider:$("provider").value.trim(),monthly_amount:amt,principal_amount:amt*count,total_installments:count,start_date:$("startDate").value,next_due_date:$("nextDueDate").value,note:$("planNote").value.trim(),status:count===paid?"settled":"open"}).eq("id",plan.id).eq("family_id",family.id));
   });
  }else if(type==="installmentPay"){
   const plan=record,paid=Number(plan.paid_installments),total=Number(plan.total_installments);
   body.innerHTML=`<p><b>${esc(plan.title)}</b></p><p>Đã thanh toán ${paid}/${total} kỳ · Còn ${total-paid} kỳ</p><p>Mỗi kỳ: <b>${money(plan.monthly_amount)}</b></p>`+
    amount("Số tiền thanh toán",plan.monthly_amount)+field("Ngày thanh toán",'<input id="paidDate" type="date" required value="'+today()+'">')+
    field("Ghi chú",'<input id="paidNote" maxlength="200" placeholder="Ghi chú (không bắt buộc)">');
   save("Lưu thanh toán",async()=>{
    const a=Number($("amount").value),monthly=Number(plan.monthly_amount);
    if(a<=0||a%monthly!==0||a>monthly*(total-paid))throw Error("Số tiền cần là bội số nguyên của tiền mỗi kỳ và không vượt số kỳ còn lại.");
    await check(db.rpc("record_installment_payment",{p_family_id:family.id,p_plan_id:plan.id,p_amount:a,p_paid_on:$("paidDate").value,p_note:$("paidNote").value.trim()}));
   });
  }else if(type==="bill"){
   body.innerHTML=field("Tên hóa đơn",'<input id="billTitle" required maxlength="120" placeholder="Điện, nước, Internet...">')+
    field("Nhà cung cấp",'<input id="payee" maxlength="120" placeholder="Tên đơn vị thu tiền">')+
    amount("Số tiền dự kiến (đ)")+
    field("Chu kỳ",'<select id="frequency"><option value="monthly">Hàng tháng</option><option value="quarterly">Hàng quý</option><option value="yearly">Hàng năm</option></select>')+
    field("Ngày đến hạn tiếp theo",'<input id="billDue" type="date" required value="'+today()+'">')+
    field("Ghi chú",'<input id="billNote" maxlength="250">');
   save("Lưu hóa đơn",async()=>{
    const n=$("billTitle").value.trim(),a=Number($("amount").value);
    if(!n||a<=0||!$("billDue").value)throw Error("Vui lòng nhập tên, số tiền và ngày đến hạn hợp lệ.");
    await check(db.from("recurring_bills").insert({...scoped,title:n,payee:$("payee").value.trim(),amount:a,frequency:$("frequency").value,next_due_date:$("billDue").value,note:$("billNote").value.trim(),active:true}));
   });
  }else if(type==="billPay"){
   body.innerHTML=`<p><b>${esc(record.title)}</b></p><p>Số tiền dự kiến: <b>${money(record.amount)}</b></p><p>Hạn thanh toán: ${record.next_due_date.split("-").reverse().join("/")}</p>`+
    amount("Số tiền đã thanh toán",record.amount)+field("Ngày thanh toán",'<input id="billPaidOn" type="date" required value="'+today()+'">')+
    field("Ghi chú",'<input id="billPaidNote" maxlength="200">');
   save("Xác nhận đã thanh toán",async()=>{
    const a=Number($("amount").value);if(a<=0)throw Error("Số tiền thanh toán phải lớn hơn 0.");
    await check(db.rpc("record_recurring_bill_payment",{p_family_id:family.id,p_bill_id:record.id,p_amount:a,p_paid_on:$("billPaidOn").value,p_note:$("billPaidNote").value.trim()}));
   });
  }else if(type==="goal"){
   body.innerHTML=field("Tên mục tiêu",'<input id="goalTitle" required maxlength="120" placeholder="Ví dụ: Quỹ dự phòng cho Cherry">')+
    amount("Số tiền mục tiêu (đ)")+
    field("Ngày dự kiến đạt mục tiêu",'<input id="goalDate" type="date">')+
    field("Ghi chú",'<input id="goalNote" maxlength="250">');
   save("Tạo mục tiêu",async()=>{
    const n=$("goalTitle").value.trim(),a=Number($("amount").value);
    if(!n||a<=0)throw Error("Vui lòng nhập tên và số tiền mục tiêu hợp lệ.");
    await check(db.from("savings_goals").insert({...scoped,title:n,target_amount:a,current_amount:0,target_date:$("goalDate").value||null,note:$("goalNote").value.trim(),status:"active"}));
   });
  }else if(type==="goalEntry"){
   body.innerHTML=`<p><b>${esc(record.title)}</b></p><p>Số dư quỹ: <b>${money(record.current_amount)}</b></p>`+
    field("Loại giao dịch",'<select id="entryType"><option value="deposit">Góp thêm vào quỹ</option><option value="withdrawal">Rút khỏi quỹ</option></select>')+
    amount("Số tiền (đ)")+
    field("Ngày thực hiện",'<input id="entryDate" type="date" required value="'+today()+'">')+
    field("Ghi chú",'<input id="entryNote" maxlength="200">');
   save("Lưu giao dịch quỹ",async()=>{
    const a=Number($("amount").value);
    if(a<=0)throw Error("Số tiền phải lớn hơn 0.");
    await check(db.rpc("record_savings_entry",{p_family_id:family.id,p_goal_id:record.id,p_amount:a,p_entry_type:$("entryType").value,p_entry_date:$("entryDate").value,p_note:$("entryNote").value.trim()}));
   });
  }else if(type==="goalHistory"){
   const history=goalEntries.filter(e=>e.goal_id===record.id).sort((a,b)=>b.entry_date.localeCompare(a.entry_date));
   body.innerHTML=`<p><b>${esc(record.title)}</b> · Số dư: ${money(record.current_amount)}</p>${history.length?history.map(e=>`<div class="debtPaymentRow"><span>${e.entry_date.split("-").reverse().join("/")}${e.note?" · "+esc(e.note):""}</span><b class="${e.entry_type==="deposit"?"positive":"negative"}">${e.entry_type==="deposit"?"+":"−"}${money(e.amount)}</b></div>`).join(""):empty("Chưa có giao dịch góp/rút.")}`;
  }else if(type==="event"){
  body.innerHTML=field("Tên sự kiện / công việc",'<input id="eventTitle" required maxlength="140" placeholder="Ví dụ: Sinh nhật Cherry">')+field("Loại sự kiện",'<select id="eventCategory"><option value="birthday">Sinh nhật</option><option value="appointment">Lịch hẹn</option><option value="school">Trường học</option><option value="payment">Thanh toán</option><option value="task">Công việc</option><option value="other">Khác</option></select>')+field("Ngày",'<input type="date" id="eventDate" required value="'+today()+'">')+field("Giờ (không bắt buộc)",'<input type="time" id="eventTime">')+field("Nhắc trước",'<select id="eventReminder"><option value="0">Đúng ngày</option><option value="15">15 phút</option><option value="30">30 phút</option><option value="60" selected>1 giờ</option><option value="1440">1 ngày</option></select>')+field("Ghi chú",'<input id="eventNote" maxlength="300">');
  save("Lưu lịch",async()=>{const title=$("eventTitle").value.trim(),event_date=$("eventDate").value;if(!title||!event_date)throw Error("Vui lòng nhập tên và ngày sự kiện.");await check(db.from("family_events").insert({...scoped,title,event_date,event_time:$("eventTime").value||null,category:$("eventCategory").value,reminder_minutes:Number($("eventReminder").value),note:$("eventNote").value.trim(),status:"open"}));tab="calendar"});
 }else if(type==="asset"||type==="assetEdit"){
   const edit=type==="assetEdit",v=(id,n)=>'<input id="'+id+'" type="number" min="0" required value="'+(n??0)+'">';
   body.innerHTML=field("Tên tài sản",'<input id="assetName" required maxlength="120" value="'+(edit?esc(record.name):"")+'">')+
    field("Nhóm tài sản",'<select id="assetCategory"><option value="real_estate">Nhà đất</option><option value="vehicle">Phương tiện</option><option value="electronics">Điện tử</option><option value="furniture">Nội thất</option><option value="gold">Vàng / trang sức</option><option value="business">Góp vốn / kinh doanh</option><option value="other">Khác</option></select>')+
    field("Giá trị ban đầu (đ)",v("assetPurchase",edit?record.purchase_value:0))+field("Giá trị hiện tại (đ)",v("assetCurrent",edit?record.current_value:0))+
    field("Ngày mua / hình thành",'<input id="assetDate" type="date" value="'+(edit&&record.acquired_on||"")+'">')+field("Ghi chú",'<input id="assetNote" maxlength="250">');
   if(edit){$("assetCategory").value=record.category||"other";$("assetNote").value=record.note||"";}
   save(edit?"Cập nhật tài sản":"Lưu tài sản",async()=>{
    const name=$("assetName").value.trim(),p=Number($("assetPurchase").value),cv=Number($("assetCurrent").value);
    if(!name||p<0||cv<0)throw Error("Vui lòng nhập tên và giá trị tài sản hợp lệ.");
    const data={name,category:$("assetCategory").value,purchase_value:p,current_value:cv,acquired_on:$("assetDate").value||null,note:$("assetNote").value.trim(),updated_at:new Date().toISOString()};
    if(edit)await check(db.from("family_assets").update(data).eq("id",record.id).eq("family_id",family.id));
    else await check(db.from("family_assets").insert({...scoped,...data,status:"owned"}));
   });
  }else if(type==="details"){
  const items=visibleTx().filter(t=>t.wallet_id===record.id);
  body.innerHTML=`<h3>${esc(record.name)}</h3>${sums(sum(items,"income",true),sum(items,"expense",true))}<h3>Giao dịch gần đây</h3>${items.slice(0,10).map(txRow).join("")||empty("Chưa có giao dịch.")}`;
 }else if(type==="alerts"){
  notificationCenter(body,modal);
  syncBudgetNotifications(list).then(()=>{if(modal.open)notificationCenter(body,modal)}).catch(e=>console.warn("Không đồng bộ được thông báo ngân sách:",e));
 }else if(type==="invite"){
  body.innerHTML='<p>Gửi mã cho người thân để họ tham gia sổ chung.</p>'+btn("Tạo mã mời","QrCode","makeInvite");
  $("makeInvite").onclick=()=>run("makeInvite",async()=>{
   const token=crypto.randomUUID().replaceAll("-","").slice(0,12).toUpperCase();
   await check(db.from("family_invites").insert({...base,token}));
   body.innerHTML='<div class="code">'+token+'</div>'+btn("Sao chép","Copy","copy");
   $("copy").onclick=()=>run("copy",async()=>{await navigator.clipboard.writeText(token);msg("Đã sao chép mã mời.")});msg("");
  });
 }else if(type==="install"){
  body.innerHTML=`<div class="install">${brand()}<p>Thêm Gia Đình Cherry vào màn hình chính để mở như một ứng dụng.</p>
  ${window.__pwaPrompt?btn("Cài đặt","Smartphone","installNow"):"<p><b>iPhone:</b> trong Safari, chọn Chia sẻ → Thêm vào Màn hình chính.</p><p><b>Android:</b> mở menu trình duyệt, chọn Cài đặt ứng dụng hoặc Thêm vào màn hình chính.</p>"}<small>Cần kết nối mạng để xem và lưu giao dịch.</small></div>`;
  if($("installNow"))$("installNow").onclick=()=>run("installNow",async()=>{await window.__pwaPrompt.prompt();window.__pwaPrompt=null;modal.close()});
 }else if(type==="backup"){
  body.innerHTML='<p>Bản sao lưu chứa dữ liệu sổ gia đình và lịch sử liên quan. Tệp được tải trực tiếp về thiết bị.</p><section class="panel backupInfo"><b>Gồm có</b><small>Giao dịch, ví, ngân sách, danh mục riêng, công nợ, trả góp, hóa đơn, quỹ tiết kiệm, tài sản, lịch gia đình, thành viên, ảnh đại diện, thông báo và nhật ký.</small></section>'+btn("Tạo bản sao lưu (.json)","Download","createBackup")+'<div class="field"><label for="restoreFile">Phục hồi từ tệp sao lưu (.json)</label><input id="restoreFile" type="file" accept="application/json,.json"></div><div id="backupStatus" class="notice" role="status"></div><p class="muted">Phục hồi sẽ thêm hoặc cập nhật bản ghi theo mã dữ liệu; không tự xóa dữ liệu hiện có. Thành viên và nhật ký kiểm toán không bị ghi đè.</p>';
  $("createBackup").onclick=()=>run("createBackup",async()=>{
   const tables=["family_members","wallets","categories","transactions","budgets","debts","debt_payments","installment_plans","installment_payments","recurring_bills","recurring_bill_payments","savings_goals","savings_goal_entries","family_assets","family_events","cherry_avatars","activity_logs","cherry_notifications"];
   const backup={format:"gia-dinh-cherry-backup",version:1,created_at:new Date().toISOString(),family:{id:family.id,name:family.name},data:{}};
   for(const table of tables){
    const rows=[];let offset=0;
    for(;;){
     let query=db.from(table).select("*").eq("family_id",family.id).range(offset,offset+499);
     if(table==="categories")query=query.eq("is_default",false);
     const page=await check(query);
     rows.push(...page);if(page.length<500)break;offset+=page.length;
    }
    backup.data[table]=rows;
   }
   const blob=new Blob([JSON.stringify(backup,null,2)],{type:"application/json;charset=utf-8"});
   const url=URL.createObjectURL(blob),a=document.createElement("a");
   const safeName=(family.name||"gia-dinh").normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").replace(/[^a-zA-Z0-9_-]+/g,"-").replace(/^-|-$/g,"").slice(0,40)||"gia-dinh";
   a.href=url;a.download="sao-luu-"+safeName+"-"+today()+".json";document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
   $("backupStatus").textContent="Đã tạo bản sao lưu gồm "+tables.length+" nhóm dữ liệu.";
  });
  $("restoreFile").onchange=async event=>{
   const file=event.target.files?.[0];if(!file)return;
   if(!owner()){msg("Chỉ chủ gia đình mới được phục hồi dữ liệu.",true);event.target.value="";return;}
   const confirmed=window.confirm("Phục hồi sẽ thêm hoặc cập nhật các bản ghi trong gia đình này theo tệp đã chọn. Dữ liệu hiện có không tự bị xóa, nhưng các bản ghi trùng mã sẽ được cập nhật. Nếu mất kết nối giữa chừng, hãy chạy lại cùng tệp để tiếp tục. Bạn đã kiểm tra đúng tệp và muốn tiếp tục?");
   if(!confirmed){event.target.value="";return;}
   const input=event.target;input.disabled=true;
   try{
    const backup=JSON.parse(await file.text());
    if(backup?.format!=="gia-dinh-cherry-backup"||backup?.version!==1||backup?.family?.id!==family.id||!backup.data||typeof backup.data!=="object")throw Error("Tệp sao lưu không hợp lệ hoặc thuộc gia đình khác.");
    const order=["wallets","categories","transactions","budgets","debts","debt_payments","installment_plans","installment_payments","recurring_bills","recurring_bill_payments","savings_goals","savings_goal_entries","family_assets","family_events","cherry_avatars","cherry_notifications"];
    for(const table of order){
     const source=backup.data[table];
     if(source!==undefined&&(!Array.isArray(source)||source.some(row=>!row||row.family_id!==family.id)))throw Error("Dữ liệu nhóm "+table+" không hợp lệ hoặc không thuộc gia đình này.");
    }
    let restored=0;
    for(const table of order){
     const source=backup.data[table];if(source===undefined)continue;
     if(!Array.isArray(source))throw Error("Dữ liệu nhóm "+table+" trong tệp không hợp lệ.");
     const rows=source.filter(row=>row&&row.family_id===family.id&&(table!=="cherry_notifications"||row.user_id===session.user.id));
     for(let i=0;i<rows.length;i+=100){
      const chunk=rows.slice(i,i+100);
      const request=table==="cherry_avatars"
       ?db.from(table).upsert(chunk,{onConflict:"family_id,kind,subject_id"})
       :db.from(table).upsert(chunk,{onConflict:"id"});
      await check(request);restored+=chunk.length;
     }
    }
    $("backupStatus").textContent="Đã phục hồi "+restored+" bản ghi. Thành viên và nhật ký kiểm toán được giữ nguyên.";
    await load();
   }catch(error){$("backupStatus").textContent=error.message||"Không thể phục hồi tệp sao lưu."; $("backupStatus").className="notice error";}
   finally{input.disabled=false;input.value="";}
  };
 }else if(type==="sync"){
  body.innerHTML='<p>Dữ liệu được lưu trong tài khoản của bạn. Tải lại để cập nhật các thay đổi từ thành viên khác.</p>'+btn("Tải lại dữ liệu","RefreshCw","syncNow");
  $("syncNow").onclick=()=>{modal.close();load()};
 }else if(type==="info"){body.innerHTML=`<section class="familyInfoHero"><div class="familyInfoHeroPhoto">${photoTag(picture("family","familyPhoto"))||I("House",54)}</div><div class="familyInfoHeroText"><h3>${esc(family.name)}</h3><p>${members.length} thành viên</p><small>Cùng nhau xây dựng hạnh phúc gia đình</small></div></section><section class="familyInfoCard"><h3>${I("UsersRound",22)} Danh sách thành viên</h3><div class="familyInfoMembers">${members.map(m=>{const n=(m.display_name||"").trim(),relation=/^ba(?:\s|$)/i.test(n)?"Ba":/^mẹ(?:\s|$)/i.test(n)?"Mẹ":"";return `<div class="familyInfoMember"><span class="familyInfoAvatar">${photoTag(picture("person",m.user_id))||esc(n.charAt(0).toUpperCase()||"T")}</span><div class="familyInfoMemberName"><b>${esc(n||"Chưa đặt tên")}</b>${relation?`<small class="familyRelation ${relation==="Ba"?"father":"mother"}">${relation}</small>`:""}</div><span class="familyRoleBadge">${m.role==="owner"?"Chủ gia đình":roleLabel(m.role)}</span></div>`}).join("")}</div></section>${owner()?`<button class="primary familyInfoAdd" id="familyInfoInvite">${I("UserPlus",22)} Thêm thành viên</button>`:""}<section class="familyInfoActions">${owner()?`<button type="button" data-family-info-action="photo">${I("Pencil",21)}<span>Đổi ảnh gia đình</span>${I("ChevronRight",18)}</button>`:""}<button type="button" data-family-info-action="members">${I("UsersRound",21)}<span>Quản lý thành viên</span>${I("ChevronRight",18)}</button><button type="button" data-family-info-action="reminder">${I("BellRing",21)}<span>Nhắc nhập chi tiêu lúc 21:00</span>${I("ChevronRight",18)}</button>${owner()?`<button type="button" data-family-info-action="invite">${I("QrCode",21)}<span>Mã mời tham gia</span>${I("ChevronRight",18)}</button>`:""}</section>`;
  if($("familyInfoInvite"))$("familyInfoInvite").onclick=()=>{modal.close();modal.remove();openModal("invite")};
  root.querySelectorAll("[data-family-info-action]").forEach(b=>b.onclick=()=>{const a=b.dataset.familyInfoAction;modal.close();modal.remove();if(a==="photo")openModal("photo","family");else if(a==="members")go("members");else if(a==="reminder")openModal("reminder");else if(a==="invite")openModal("invite")});
 }else if(type==="account"){
  body.innerHTML=`<div class="familyPhoto">${photoTag(picture("person",session.user.id))}</div><h3>${esc(displayName())}</h3><p>${esc(session.user.email)}</p>`+btn("Đổi ảnh cá nhân","Pencil","editProfile","secondary");
  $("editProfile").onclick=()=>{modal.close();modal.remove();openModal("photo","person")};
 }
 modal.showModal();
}
