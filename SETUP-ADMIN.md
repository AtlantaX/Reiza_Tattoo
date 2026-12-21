# Configuração do painel administrativo

O painel `/admin` autentica com Supabase Auth e só mostra os dados para contas que tenham `admin` em `public.user_roles`.

1. No Supabase, habilite Email/Password em Authentication > Providers.
2. Crie a conta da tatuadora em Authentication > Users. Não crie um cadastro público de administradores no site.
3. Copie o UUID dessa conta.
4. No SQL Editor, execute o comando abaixo substituindo o UUID:

```sql
insert into public.user_roles (user_id, role)
values ('UUID-DA-CONTA-DA-ARTISTA', 'admin')
on conflict (user_id, role) do nothing;
```

5. Configure no ambiente de servidor `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY` e `SUPABASE_SERVICE_ROLE_KEY`. A chave `SUPABASE_SERVICE_ROLE_KEY` é secreta e deve existir somente no servidor. Nunca use prefixo `VITE_` nela nem a envie ao navegador.
6. Configure também `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY` para o cliente.
7. Aplique as migrations de `drizzle/migrations/` no projeto Supabase antes de publicar.

A conta autenticada sem o registro em `user_roles` não consegue consultar pedidos nem alterar a agenda. Não compartilhe credenciais de acesso pelo site público.
