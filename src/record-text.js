// Normaliza apenas o tipo de quebra de linha. Não remove espaços, tabs ou linhas vazias.
export function preserveRecordText(value) {
  return String(value ?? '').replace(/\r\n?/g, '\n');
}
