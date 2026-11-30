import { it, expect } from 'vitest';
import { CreateMessage, CreateTicket } from '@/features/support/validation';
import { resolveInputs, AttachmentError } from '@/features/support/attachments.server';

const png = 'data:image/png;base64,' + btoa('fake-png-bytes');

it('valida anexos no chamado e na mensagem', () => {
  expect(CreateTicket.parse({ title: 'Erro', attachments: [{ name: 'a.png', data_base64: png }] }).attachments).toHaveLength(1);
  expect(CreateMessage.safeParse({ body: '', attachments: [{ name: 'a.png', data_base64: png }] }).success).toBe(true);
  expect(CreateMessage.safeParse({ body: '' }).success).toBe(false);
  expect(CreateMessage.safeParse({ body: 'oi', attachments: [{ name: 'x' }] }).success).toBe(false);
  expect(CreateTicket.safeParse({ title: 'Erro', attachments: Array.from({ length: 11 }, () => ({ name: 'a.png', data_base64: png })) }).success).toBe(false);
});

it('decodifica base64, deduz o tipo e bloqueia executáveis', async () => {
  const [f] = await resolveInputs([{ name: 'erro.png', data_base64: png }]);
  expect(f!.type).toBe('image/png');
  expect(new TextDecoder().decode(f!.bytes)).toBe('fake-png-bytes');
  await expect(resolveInputs([{ name: 'virus.exe', data_base64: btoa('x') }])).rejects.toBeInstanceOf(AttachmentError);
  await expect(resolveInputs([{ name: 'a.png', url: 'http://inseguro.com/a.png' }])).rejects.toMatchObject({ code: 'attachment_invalid' });
  await expect(resolveInputs([{ name: 'vazio.txt', data_base64: '' as string, url: undefined }])).rejects.toBeInstanceOf(AttachmentError);
});
