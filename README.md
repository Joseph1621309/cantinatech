# CantinaTech — Plataforma Corporativa de Gestão e Pré-Atendimento de Cantinas

Aplicação web responsiva (**Desktop PC + Mobile + PWA instalável**) desenvolvida em português (PT-BR) para pré-atendimento, fila em tempo real, gestão de catálogo, estoque com ficha técnica (BOM), fornecedores, auditoria LGPD e inteligência financeira corporativa.

## Arquitetura e Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, React Router DOM, Recharts, Lucide Icons, `vite-plugin-pwa`.
- **Backend:** Node.js 22+, Express 4, WebSockets (`ws`) para atualização em tempo real (`/ws`), especificação OpenAPI 3.0 (`/api/v1/openapi.json`).
- **Banco de Dados:** SQLite relacional nativo (`node:sqlite` / `DatabaseSync`, arquivo `cantinatech.db`) com `PRAGMA foreign_keys = ON`, migrações versionadas idempotentes, índices de performance e transações ACID (`BEGIN IMMEDIATE` / `COMMIT` / `ROLLBACK`).

> **Nota técnica sobre o banco de dados e adaptadores externos:** Optou-se pelo SQLite relacional local (`node:sqlite`) por não haver instância externa de PostgreSQL em execução neste ambiente de execução. Todas as regras relacionais, chaves estrangeiras, transações ACID e histórico de movimentações permanecem íntegras; para escala multi-instância em produção, a camada de conexão (`src/database/connection.ts`) pode ser apontada para PostgreSQL. Pagamentos (PIX e Cartão) e envio de e-mail de recuperação de senha operam via adaptadores demonstrativos simulados, sinalizados na interface.

## Credenciais Demonstrativas (Senha padrão: `Cantina@2026`)

Você também pode acessar `/acesso-demo` para entrar com um clique em qualquer perfil:

| Perfil | E-mail | Escopo principal |
| :--- | :--- | :--- |
| Cliente Interno (Colaborador) | `interno@cantinatech.demo` | Cardápio, carrinho, checkout, pedidos, comprovantes, suporte |
| Cliente Externo (Visitante) | `externo@cantinatech.demo` | Mesmo fluxo de compra com validação de CPF |
| Funcionário da Cantina | `cozinha@cantinatech.demo` | Fila cronológica, KDS (`/painel-cozinha`), preparo, código de retirada, ocorrências |
| Gerente | `gerente@cantinatech.demo` | CRUD produtos/categorias/fornecedores, estoque BOM, equipe, regras e horários |
| Proprietário / Dono | `proprietario@cantinatech.demo` | Analytics financeiro, custos/margens, exportação CSV, auditoria (sem PII operacional) |

## Telas Públicas / Físicas Dedicadas

- `/monitor-clientes`: Monitor público de chamada de retirada (zero PII — exibe apenas número par do pedido e status).
- `/painel-cozinha`: Kitchen Display System (KDS) em tela cheia para a equipe de produção.
- `/documentacao`: Documentação funcional, regras de negócio (RN01–RN10) e referência OpenAPI.

## Comandos Principais

```bash
# Instalar dependências (se necessário)
npm install

# Executar servidor de desenvolvimento (API + WebSocket + Vite em http://localhost:3000)
npm run dev

# Verificação de tipos TypeScript
npm run lint

# Executar suíte de testes automatizados (auth, pedidos, RN01-RN10, estoque, RBAC)
npm test

# Build de produção
npm run build
npm start
```
