/* Write the small, uncompressed ZIP package required by an XLSX workbook. */
function zipWorkbook(files){
  const encoder=new TextEncoder(),parts=[],directory=[];
  let offset=0,directorySize=0;
  const crcTable=Uint32Array.from({length:256},(_,n)=>{
    for(let bit=0;bit<8;bit++)n=(n>>>1)^((n&1)?0xedb88320:0);
    return n;
  });
  for(const [path,content] of Object.entries(files)){
    const name=encoder.encode(path),data=encoder.encode(content);
    let crc=0xffffffff;
    for(const byte of data)crc=(crc>>>8)^crcTable[(crc^byte)&255];
    crc^=0xffffffff;
    const local=new DataView(new ArrayBuffer(30));
    local.setUint32(0,0x04034b50,true);
    local.setUint16(4,20,true);
    local.setUint16(12,33,true);
    local.setUint32(14,crc,true);
    local.setUint32(18,data.length,true);
    local.setUint32(22,data.length,true);
    local.setUint16(26,name.length,true);
    parts.push(local.buffer,name,data);

    const central=new DataView(new ArrayBuffer(46));
    central.setUint32(0,0x02014b50,true);
    central.setUint16(4,20,true);
    central.setUint16(6,20,true);
    central.setUint16(14,33,true);
    central.setUint32(16,crc,true);
    central.setUint32(20,data.length,true);
    central.setUint32(24,data.length,true);
    central.setUint16(28,name.length,true);
    central.setUint32(42,offset,true);
    directory.push(central.buffer,name);
    offset+=30+name.length+data.length;
    directorySize+=46+name.length;
  }
  const end=new DataView(new ArrayBuffer(22)),count=directory.length/2;
  end.setUint32(0,0x06054b50,true);
  end.setUint16(8,count,true);
  end.setUint16(10,count,true);
  end.setUint32(12,directorySize,true);
  end.setUint32(16,offset,true);
  return new Blob([...parts,...directory,end.buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}

function makeLedgerWorkbook(rows){
  const width=Math.max(7,...rows.slice(0,1).map(r=>r.length));
  const lastColumn=String.fromCharCode(64+Math.min(26,width));
  const escapeXml=value=>String(value??'').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g,'')
    .replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
  const body=rows.map((row,i)=>{
    const cells=row.map((value,j)=>{
      const address=String.fromCharCode(65+j)+(i+1);
      if(typeof value==='number'&&Number.isFinite(value))return '<c r="'+address+'"><v>'+value+'</v></c>';
      return '<c r="'+address+'" t="inlineStr"><is><t xml:space="preserve">'+escapeXml(value)+'</t></is></c>';
    });
    return '<row r="'+(i+1)+'">'+cells.join('')+'</row>';
  }).join('');
  const sheetNS='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
  const packageNS='http://schemas.openxmlformats.org/package/2006/relationships';
  const documentNS='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
  return zipWorkbook({
    '[Content_Types].xml':'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>',
    '_rels/.rels':'<Relationships xmlns="'+packageNS+'"><Relationship Id="rId1" Type="'+documentNS+'/officeDocument" Target="xl/workbook.xml"/></Relationships>',
    'xl/workbook.xml':'<workbook xmlns="'+sheetNS+'" xmlns:r="'+documentNS+'"><sheets><sheet name="記帳明細" sheetId="1" r:id="rId1"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels':'<Relationships xmlns="'+packageNS+'"><Relationship Id="rId1" Type="'+documentNS+'/worksheet" Target="worksheets/sheet1.xml"/></Relationships>',
    'xl/worksheets/sheet1.xml':'<worksheet xmlns="'+sheetNS+'"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="6" width="18" customWidth="1"/><col min="7" max="7" width="34" customWidth="1"/></cols><sheetData>'+body+'</sheetData><autoFilter ref="A1:'+lastColumn+rows.length+'"/></worksheet>'
  });
}
