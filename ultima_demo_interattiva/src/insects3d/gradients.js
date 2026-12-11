// Le 10 sfumature di colore. Nelle immagini il colore corre da sinistra a destra;
// 'rot' dice come ruotarle per mostrarle in un quadrato (dall'alto in basso).
const urls = import.meta.glob('../assets/grad/g*.png', { eager: true, query: '?url', import: 'default' })
export const GRADIENTS = Array.from({ length: 10 }, (_, i) => ({
  url: urls[`../assets/grad/g${i + 1}.png`],
  rot: i === 8 ? 90 : -90
}))
