import { it, expect } from 'vitest';
import { Evaluation } from '@/features/support/validation';
it('avaliação aceita resultado e variações', () => {
  expect(Evaluation.parse({ resultado: 'aprovado' }).resultado).toBe('aprovado');
  expect(Evaluation.parse({ resultado: 'Aprovado em partes', comentario: 'falta a 123' })).toMatchObject({ resultado: 'parcial', comentario: 'falta a 123' });
  expect(Evaluation.parse({ resultado: 'rejeitado' }).resultado).toBe('rejeitado');
  expect(Evaluation.parse({ aprovado: true }).resultado).toBe('aprovado');
  expect(Evaluation.parse({ aprovado: false }).resultado).toBe('rejeitado');
  expect(Evaluation.safeParse({ resultado: 'talvez' }).success).toBe(false);
  expect(Evaluation.safeParse({}).success).toBe(false);
});
