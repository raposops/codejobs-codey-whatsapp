const WHATSAPP_MAX_LENGTH = 4000;

/**
 * Converte Markdown padrão em formatação nativa limpa para WhatsApp
 * e respeita o limite de 4.096 caracteres por mensagem da Cloud API.
 */
export function formatForWhatsApp(text: string): string[] {
  const formatted = text
    // Converte **negrito** para *negrito* do WhatsApp
    .replace(/\*\*(.+?)\*\*/g, '*$1*')
    // Remove headings markdown (#, ##, ###)
    .replace(/^#{1,6}\s+(.+)$/gm, '*$1*')
    // Converte links [texto](url) evitando duplicar quando o texto já é a própria URL
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_match, label: string, url: string) => {
      const normLabel = label.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '').toLowerCase();
      const normUrl = url.replace(/^https?:\/\/(www\.)?/i, '').replace(/\/+$/, '').toLowerCase();
      return normLabel === normUrl ? url : `${label}: ${url}`;
    })
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  if (formatted.length <= WHATSAPP_MAX_LENGTH) {
    return [formatted];
  }

  const chunks: string[] = [];
  const paragraphs = formatted.split('\n\n');
  let buffer = '';

  for (const para of paragraphs) {
    if ((buffer ? `${buffer}\n\n${para}` : para).length <= WHATSAPP_MAX_LENGTH) {
      buffer = buffer ? `${buffer}\n\n${para}` : para;
    } else {
      if (buffer) chunks.push(buffer);
      buffer = para.slice(0, WHATSAPP_MAX_LENGTH);
    }
  }

  if (buffer) chunks.push(buffer);
  return chunks;
}
