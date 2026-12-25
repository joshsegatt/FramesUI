declare module '*.jpg' {
  const url: string
  export default url
}
declare module '*.mp4' {
  const url: string
  export default url
}
declare module '*.webp' {
  const url: string
  export default url
}
declare module '*.svg' {
  const url: string
  export default url
}
// Arquivos de uma pasta de uma vez (os seletores do Studio): o Vite troca na hora de montar pelo endereço de cada um.
interface ImportMeta {
  glob(pattern: string, options: { eager: true; import: 'default' }): Record<string, string>
}
