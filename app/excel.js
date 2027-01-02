import {template} from "./xlsx-template.js";

// Store the XML parts in a ZIP without requiring a third-party network request.
function pack(parts){
 const encoder=new TextEncoder(),data=[],directory=[];
 let offset=0,directorySize=0;
 function header(size,fields){
  const buffer=new Uint8Array(size),view=new DataView(buffer.buffer);
  for(const [at,n,short] of fields) short?view.setUint16(at,n,true):view.setUint32(at,n,true);
  return buffer;
 }
 for(const [path,xml] of Object.entries(parts)){
  const name=encoder.encode(path),bytes=encoder.encode(xml);
  let crc=-1;
  for(const byte of bytes){
   crc^=byte;
   for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);
  }
  const fields=[[0,20,true],[8,33,true],[10,~crc],[14,bytes.length],[18,bytes.length],[22,name.length,true]];
  data.push(header(30,[[0,0x04034b50],...fields.map(([at,...v])=>[at+4,...v])]),name,bytes);
  directory.push(header(46,[[0,0x02014b50],[4,20,true],...fields.map(([at,...v])=>[at+6,...v]),[42,offset]]),name);
  offset+=30+name.length+bytes.length;
  directorySize+=46+name.length;
 }
 const n=directory.length/2;
 const end=header(22,[[0,0x06054b50],[8,n,true],[10,n,true],[12,directorySize],[16,offset]]);
 return new Blob([...data,...directory,end],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
}

const xml=s=>String(s??"").replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]/gu,"�")
 .replace(/_x[0-9a-f]{4}_/ig,v=>"_x005F_"+v.slice(1)).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
export function makeXlsx(list,book,month,summary=null){
 if(list.length>1048571)throw Error("Quá nhiều giao dịch. Hãy lọc lại danh sách.");
 const rows=list.map((t,i)=>{
  const r=i+6,inc=t.kind==="income",date=Date.parse(t.occurred_on+"T00:00:00Z")/86400000+25569,amount=Number(t.amount);
  if(!Number.isFinite(date)||!Number.isFinite(amount))throw Error("Ngày hoặc số tiền không hợp lệ.");
  // Inline text, never formulas, even if a note starts with '='.
  const cell=(col,style,v)=>'<x:c r="'+col+r+'" s="'+style+'" t="inlineStr"><x:is><x:t xml:space="preserve">'+xml(v)+'</x:t></x:is></x:c>';
  const number=(col,style,v)=>'<x:c r="'+col+r+'" s="'+style+'" t="n"><x:v>'+v+'</x:v></x:c>';
  const note=String(t.note??"");
  if(note.length>32767)throw Error("Ghi chú quá dài để xuất Excel.");
  return '<x:row r="'+r+'" ht="'+(note.length>40?45:19)+'" customHeight="1">'+
   number("B",13,date)+cell("C",14,t.transfer_group_id?"Chuyển":inc?"Thu":"Chi")+cell("D",2,t.category)+cell("E",2,t.wallet)+
   number("F",inc?18:17,amount)+cell("G",19,note)+cell("H",19,(t.kind==="income"?"Người thu: ":"Người chi: ")+((t.performed_by_name||"Không xác định")+"; ghi nhận: "+(t.created_by_name||"Không xác định")))+'</x:row>';
 }).join("");
 const sheet="xl/worksheets/sheet1.xml";
 const summaryRows=summary?[
  ["TỔNG KẾT TÀI CHÍNH",null],["Tổng thu",Number(summary.income||0)],["Tổng chi",Number(summary.expense||0)],
  ["Thu trừ chi",Number(summary.income||0)-Number(summary.expense||0)],["Số dư đầu kỳ",Number(summary.opening||0)],
  ["Số dư cuối kỳ",Number(summary.closing||0)],["Hạn mức ngân sách",Number(summary.budget||0)],
  ["Tỷ lệ tiết kiệm",summary.savingRate===null?"Chưa có dữ liệu":Number(summary.savingRate)+"%"]
 ].map((item,i)=>{const r=7+list.length+i,label=xml(item[0]),value=item[1];
  const left='<x:c r="B'+r+'" s="3" t="inlineStr"><x:is><x:t>'+label+'</x:t></x:is></x:c>';
  const right=value===null?"":typeof value==="number"?'<x:c r="F'+r+'" s="14" t="n"><x:v>'+value+'</x:v></x:c>':'<x:c r="F'+r+'" s="1" t="inlineStr"><x:is><x:t>'+xml(value)+'</x:t></x:is></x:c>';
  return '<x:row r="'+r+'" ht="19" customHeight="1">'+left+right+'</x:row>';
 }).join(""):"";
 const content=template[sheet].replace("{{book}}",()=>xml(book)).replace("{{month}}",()=>xml(month))
  .replace("{{last}}",5+list.length).replace("<!--transactions-->",()=>rows+summaryRows);
 return pack({...template,[sheet]:content});
}
