// Receipt OCR runs in the browser. The image and recognized text are not uploaded or saved.
let workerPromise=null;
async function worker(){
 if(!workerPromise){
  workerPromise=import("https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.esm.min.js")
   .then(mod=>{
    const api=mod.default||mod;
    const createWorker=api.createWorker||mod.createWorker;
    if(typeof createWorker!=="function")throw Error("Không tải được hàm khởi tạo bộ đọc hóa đơn. Vui lòng thử lại.");
    return createWorker("vie+eng",1,{logger:()=>{}});
   })
   .catch(error=>{workerPromise=null;throw error});
 }
 return workerPromise;
}
export function parseReceiptTotal(text){
 const lines=String(text||"").split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 const totalPattern=/(tong\s*(cong|thanh\s*toan)|thanh\s*tien|can\s*thanh\s*toan|total\s*(due|amount)?|amount\s*due)/i;
 for(let i=lines.length-1;i>=0;i--){
  const line=lines[i].normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase();
  if(!totalPattern.test(line))continue;
  const values=[...line.matchAll(/(?:\d{1,3}(?:[.,\s]\d{3})+|\d{4,12})(?:\s*(?:vnd|đ|dong))?/gi)]
   .map(m=>Number(m[0].replace(/[^0-9]/g,"")))
   .filter(n=>Number.isSafeInteger(n)&&n>=1000&&n<=1000000000);
  if(values.length)return values[values.length-1];
 }
 return null;
}
export async function readReceipt(file,{onStatus}={}){
 if(!(file instanceof Blob)||!/^image\/(jpeg|png|webp)$/i.test(file.type))throw Error("Chỉ hỗ trợ ảnh JPG, PNG hoặc WebP.");
 if(file.size>8*1024*1024)throw Error("Ảnh hóa đơn tối đa 8 MB.");
 onStatus?.("Đang tải bộ nhận diện chữ tiếng Việt…");
 const w=await worker();
 onStatus?.("Đang đọc nội dung hóa đơn…");
 const result=await w.recognize(file);
 const text=String(result?.data?.text||"").trim();
 if(!text)throw Error("Chưa đọc được chữ. Hãy chụp lại hóa đơn rõ và đủ sáng.");
 return {text,amount:parseReceiptTotal(text)};
}
