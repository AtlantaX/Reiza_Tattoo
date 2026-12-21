# REIZA TATTOO — publicação e validação

## O que foi integrado nesta versão
- Galeria MorphGallery com transição WebGL, navegação por teclado, swipe e fallback sem WebGL.
- A galeria usa as imagens e categorias já existentes no portfólio REIZA TATTOO.
- Projeto já possui React, TypeScript, Tailwind CSS v4, estrutura shadcn em `src/components/ui` e `lucide-react`; não é necessário recriar o projeto com shadcn CLI.
- Fluxo de agendamento e painel administrativo mantidos.

## Rodar localmente
1. Instale Node.js 22 ou superior.
2. Na pasta do projeto, instale dependências com `npm install` (ou `bun install`, se usar Bun).
3. Copie `.env.example` para `.env` e preencha as variáveis do Supabase.
4. Rode `npm run dev`.
5. Rode `npm run lint` e `npm test`.
6. Rode `npm run build` antes de publicar.

## Supabase obrigatório
1. Crie/abra o projeto Supabase usado pelo site.
2. Aplique `drizzle/migrations/0000_migration.sql` no SQL Editor.
3. Em Authentication > Providers, habilite Email/Password.
4. Crie a conta da artista em Authentication > Users.
5. Copie o UUID da conta e execute o SQL abaixo, substituindo o valor:

```sql
insert into public.user_roles (user_id, role)
values ('UUID-DA-CONTA-DA-ARTISTA', 'admin')
on conflict (user_id, role) do nothing;
```

6. Configure as variáveis de ambiente no host:
   - `SUPABASE_URL`
   - `SUPABASE_PUBLISHABLE_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY` (somente servidor, nunca `VITE_`)
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
7. Não publique `.env`, service role key, senhas, tokens ou dados de clientes no Git.

## Publicação
- Faça deploy como aplicação TanStack Start/Vite com runtime Node compatível, não como site estático puro: as server functions de agendamento e administração precisam executar no servidor.
- Cadastre as variáveis no ambiente de produção antes do deploy.
- Configure o domínio e teste `/`, `/artista`, `/galeria`, `/agendar` e `/admin`.
- Faça um agendamento de teste, confirme no painel, altere o horário e cancele o pedido de teste.
- Apague o pedido de teste depois da validação.
- Teste o painel em janela anônima e confirme que visitantes sem login não conseguem acessar os dados.

## Antes de entregar ao cliente
- Substitua as imagens demonstrativas pelas fotos reais autorizadas da artista. O portfólio só deve exibir trabalhos que a artista autorizou.
- Confira nome, bio, estilos, endereço/área de atendimento, WhatsApp e links sociais.
- Defina política de sinal, cancelamento, atrasos, orçamento e confirmação manual com a artista. O site não deve prometer preço ou horário sem validação humana.
- Configure domínio, favicon e imagem social/OG.
- Faça um teste em celular real e desktop.
- Confirme que a conta admin e os backups do Supabase estão sob controle da artista.

## Segurança e privacidade
- A chave `SUPABASE_SERVICE_ROLE_KEY` concede acesso elevado e deve existir apenas no servidor.
- Nunca crie cadastro público de administradores.
- A tabela de solicitações contém dados pessoais. Restrinja o acesso administrativo e não exporte/compartilhe os dados sem necessidade.
- O consentimento atual cobre contato sobre a solicitação. A artista deve revisar um aviso de privacidade adequado ao seu uso e às obrigações legais aplicáveis.
