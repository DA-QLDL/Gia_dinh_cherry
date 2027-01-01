import {pushKey} from "./push-key.js";

const storeKey="cherry:push-device";
const getLocal=()=>{try{return JSON.parse(localStorage.getItem(storeKey)||"null")}catch{return null}};
const base64=()=>Uint8Array.from(atob(pushKey.replaceAll("-","+").replaceAll("_","/")),c=>c.charCodeAt(0));
const supported=()=>typeof Notification!=="undefined"&&typeof PushManager!=="undefined"&&"serviceWorker" in navigator;
export async function deviceStatus(db,user){
 if(!supported())return "unsupported";
 if(Notification.permission==="denied")return "denied";
 const local=getLocal();
 if(local?.user!==user||Notification.permission!=="granted")return "off";
 const reg=await navigator.serviceWorker.getRegistration();
 if(!await reg?.pushManager.getSubscription())return "off";
 const {data,error}=await db.from("cherry_push_devices").select("id").eq("id",local.id).maybeSingle();
 if(error)throw Error("Không kiểm tra được thông báo. Hãy thử lại khi có mạng.");
 return data?"on":"off";
}
export async function disablePush(db,user){
 const local=getLocal();if(local?.user!==user)return;
 const reg=await navigator.serviceWorker.getRegistration();
 const sub=await reg?.pushManager.getSubscription();
 if(sub)await sub.unsubscribe();
 const {error}=await db.from("cherry_push_devices").delete().eq("id",local.id);
 if(error)throw Error("Chưa xóa được đăng ký. Kiểm tra mạng và thử lại.");
 localStorage.removeItem(storeKey);
}
export async function enablePush(db,user){
 if(!supported())throw Error("Trình duyệt chưa hỗ trợ. Trên iPhone, hãy thêm Cherry vào Màn hình chính và mở lại từ biểu tượng.");
 if(await Notification.requestPermission()!=="granted")throw Error("Hãy cho phép thông báo của Cherry trong cài đặt thiết bị.");
 const reg=await navigator.serviceWorker.getRegistration();
 if(!reg?.active)throw Error("Hãy tải lại Cherry rồi thử bật thông báo.");
 const old=getLocal();
 if(old?.user===user)await disablePush(db,user);
 else if(old)throw Error("Thiết bị đang dùng tài khoản khác. Hãy tắt thông báo ở tài khoản đó trước.");
 const previous=await reg.pushManager.getSubscription();
 if(previous)await previous.unsubscribe();
 const sub=await reg.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:base64()});
 const id=crypto.randomUUID();
 try{
  localStorage.setItem(storeKey,JSON.stringify({id,user}));
  const {error}=await db.from("cherry_push_devices").insert({id,subscription:sub.toJSON()});
  if(error)throw Error("Không đăng ký được thiết bị. Hãy kiểm tra mạng và thử lại.");
 }catch(e){
  await sub.unsubscribe().catch(()=>{});
  localStorage.removeItem(storeKey);throw e;
 }
}
export async function testPush(db,user){
 const local=getLocal();
 if(local?.user!==user)throw Error("Bật thông báo trên thiết bị này trước.");
 const {data,error}=await db.functions.invoke("cherry-reminder",{body:{device:local.id}});
 if(data?.status==="wait")throw Error("Hãy chờ 30 giây rồi thử lại.");
 if(data?.status==="expired")throw Error("Đăng ký đã hết hạn. Hãy tắt rồi bật lại thông báo.");
 if(error||!data?.ok)throw Error("Chưa gửi được. Hãy kiểm tra quyền thông báo và thử lại.");
}
