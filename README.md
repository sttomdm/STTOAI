# STTOAI — starter de plataforma SaaS

Este pacote é uma base profissional inicial: interface responsiva, cadastro/login, banco SQLite, histórico, integração de geração por API, planos e início de checkout Mercado Pago.

## Requisitos
- Node.js 20 ou superior
- Chaves de API para IA e Mercado Pago quando quiser ativar esses recursos

## Rodar localmente
1. Instale Node.js no computador ou ambiente de desenvolvimento.
2. Extraia o ZIP e entre na pasta do projeto.
3. Copie `.env.example` para `.env`.
4. Preencha `JWT_SECRET`, `OPENAI_API_KEY`, `MERCADOPAGO_ACCESS_TOKEN` e `APP_URL`.
5. Execute `npm install` e `npm start`.
6. Abra `http://localhost:3000`.

## O que já existe
- Landing page responsiva e páginas/áreas de ferramentas
- Registro, login e token de sessão
- Banco SQLite com usuários, histórico e registros de checkout
- Endpoint de geração conectado à API OpenAI quando a chave está configurada
- Limite de gerações por plano
- Criação de preferência de checkout Mercado Pago
- Endpoint administrativo básico para alterar plano

## O que falta antes de cobrar clientes reais
- Implementar e testar validação segura do webhook Mercado Pago; conferir pagamento diretamente na API do provedor antes de conceder plano.
- Implementar renovação recorrente/assinatura, cancelamento, reembolso e gestão de cobrança.
- Adicionar verificação de e-mail, recuperação de senha, rate limiting, proteção contra abuso e logs.
- Revisar segurança, privacidade, LGPD, termos de uso, política de cancelamento e suporte.
- Migrar SQLite para banco gerenciado se houver múltiplas instâncias/escala.
- Configurar HTTPS, domínio, backups, monitoramento e deploy.
- Configurar custos/limites de API para evitar gastos inesperados.

**Não publique cobrando antes de terminar e testar esses pontos.** Tokens secretos devem ficar no servidor, nunca no HTML ou no navegador.

## API
- `GET /api/health`
- `GET /api/plans`
- `POST /api/register` `{name,email,password}`
- `POST /api/login` `{email,password}`
- `GET /api/me` (Bearer token)
- `GET /api/history` (Bearer token)
- `POST /api/generate` `{tool,prompt}` (Bearer token)
- `POST /api/checkout` `{plan:"pro"|"premium"}` (Bearer token)
- `POST /api/payment-webhook` (esqueleto; validação ainda pendente)

## Admin
O endpoint `/api/admin/upgrade` usa `ADMIN_EMAIL` como controle simples. Substitua por uma autorização administrativa robusta antes de produção.
