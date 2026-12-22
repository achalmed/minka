/**
 * UN PDF DE UNA PÁGINA CON UNA IMAGEN (2026-12-21, Edison: «dame la opción de descargar en PDF para compartirlo»). Se arma
 * en el equipo, sin dependencias: el JPEG va tal cual (DCTDecode) y ocupa toda la página, que toma su proporción con el
 * lado corto de una A4, para que en el celular no salga con franjas blancas y se imprima ajustada a la hoja. Es la misma
 * técnica con que la Mesa de Partes (Punku) vuelve PDF las páginas fotografiadas. Puro; pruebas en
 * `pruebas/pdfDeImagen.test.ts`.
 */
const LADO_A4 = 595.28

export function pdfDeImagen(jpeg: Uint8Array, ancho: number, alto: number): Uint8Array<ArrayBuffer> {
  if (!jpeg.length || !(ancho > 0 && alto > 0)) throw new Error('No hay imagen que poner en el PDF.')
  const escala = LADO_A4 / Math.min(ancho, alto)
  const w = (ancho * escala).toFixed(2)
  const h = (alto * escala).toFixed(2)
  const ascii = new TextEncoder()
  const partes: Uint8Array[] = []
  const inicios: number[] = []
  let largo = 0
  const poner = (b: Uint8Array | string) => {
    const bytes = typeof b === 'string' ? ascii.encode(b) : b
    partes.push(bytes)
    largo += bytes.length
  }
  const objeto = (cuerpo: string, datos?: Uint8Array) => {
    inicios.push(largo)
    poner(`${inicios.length} 0 obj\n${cuerpo}\n`)
    if (datos) { poner('stream\n'); poner(datos); poner('\nendstream\n') }
    poner('endobj\n')
  }
  poner('%PDF-1.4\n')
  poner(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]))   // bytes altos: «este archivo es binario»
  const dibujo = ascii.encode(`q ${w} 0 0 ${h} 0 0 cm /Im Do Q`)
  objeto('<< /Type /Catalog /Pages 2 0 R >>')
  objeto('<< /Type /Pages /Kids [3 0 R] /Count 1 >>')
  objeto(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im 5 0 R >> >> /Contents 4 0 R >>`)
  objeto(`<< /Length ${dibujo.length} >>`, dibujo)
  objeto(`<< /Type /XObject /Subtype /Image /Width ${ancho} /Height ${alto} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>`, jpeg)
  // La tabla de referencias: cada entrada mide exactamente 20 bytes.
  const xref = largo
  const n = inicios.length + 1
  poner(`xref\n0 ${n}\n0000000000 65535 f \n${inicios.map((i) => `${String(i).padStart(10, '0')} 00000 n \n`).join('')}`)
  poner(`trailer\n<< /Size ${n} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`)
  const salida: Uint8Array<ArrayBuffer> = new Uint8Array(largo)
  let en = 0
  for (const b of partes) { salida.set(b, en); en += b.length }
  return salida
}
