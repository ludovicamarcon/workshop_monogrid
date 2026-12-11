// I 10 gradienti esatti del file Figma (immagini scaricate in src/assets/grad).
// Nelle immagini il colore corre da sinistra a destra; in Figma sono ruotate di 90°,
// quindi nella pagina vanno dall'alto in basso. 'rot' dice come ruotarle.
const urls = import.meta.glob('../assets/grad/g*.png', { eager: true, query: '?url', import: 'default' })
export const GRADIENTS = Array.from({ length: 10 }, (_, i) => ({
  url: urls[`../assets/grad/g${i + 1}.png`],
  rot: i === 8 ? 90 : -90 // il nono (riga 2, colonna 4) è ruotato dall'altra parte
}))
