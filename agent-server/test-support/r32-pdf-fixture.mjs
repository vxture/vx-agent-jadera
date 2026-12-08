/** Small three-page actual PDF. Standard CJK CID font exercises matching CMaps. */
export function pdfBytes(){
 const text=['招标原文 第一页','技术要求 第二页','验收说明 第三页'];
 const unicode=s=>{const b=Buffer.from(s,'utf16le');for(let i=0;i<b.length;i+=2){const a=b[i];b[i]=b[i+1];b[i+1]=a;}return b.toString('hex');};
 const objects=['<< /Type /Catalog /Pages 2 0 R >>','<< /Type /Pages /Kids [3 0 R 5 0 R 7 0 R] /Count 3 >>'];
 for(let i=0;i<3;i++){objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 9 0 R >> >> /Contents '+(4+i*2)+' 0 R >>');const stream='BT /F1 24 Tf 56 750 Td <'+unicode(text[i])+'> Tj ET\n';objects.push('<< /Length '+Buffer.byteLength(stream)+' >>\nstream\n'+stream+'endstream');}
 objects.push('<< /Type /Font /Subtype /Type0 /BaseFont /STSong-Light /Encoding /UniGB-UCS2-H /DescendantFonts [10 0 R] >>','<< /Type /Font /Subtype /CIDFontType0 /BaseFont /STSong-Light /CIDSystemInfo << /Registry (Adobe) /Ordering (GB1) /Supplement 4 >> /DW 1000 >>');
 const chunks=['%PDF-1.7\n'],offsets=[0];for(const [i,o]of objects.entries()){offsets.push(Buffer.byteLength(chunks.join('')));chunks.push((i+1)+' 0 obj\n'+o+'\nendobj\n');}
 const start=Buffer.byteLength(chunks.join(''));chunks.push('xref\n0 '+(objects.length+1)+'\n0000000000 65535 f \n'+offsets.slice(1).map(n=>String(n).padStart(10,'0')+' 00000 n \n').join('')+'trailer\n<< /Size '+(objects.length+1)+' /Root 1 0 R >>\nstartxref\n'+start+'\n%%EOF');return Buffer.from(chunks.join(''));
}
