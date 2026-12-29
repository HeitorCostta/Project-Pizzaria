# Project-Pizzaria

API de caixa para registrar os produtos consumidos de uma comanda de papel, receber pagamentos parciais e fechar a venda. O histórico reúne os itens, os preços registrados no lançamento e os pagamentos recebidos.

## Stack e instalação

Node.js 22+, TypeScript, Express 4, Zod, Prisma 5 e PostgreSQL. Crie o banco PostgreSQL, copie `.env.example` para `.env` e ajuste `DATABASE_URL` antes de executar os comandos abaixo.

```sh
npm ci
npx prisma generate
npx prisma migrate deploy
npm run dev
```

| Variável | Uso |
| --- | --- |
| `DATABASE_URL` | URL PostgreSQL do banco da aplicação |
| `PORT` | Porta HTTP, com padrão `3333` |
| `TEST_DATABASE_URL` | URL de um banco dedicado aos testes de integração, com permissão para criar schemas |

`npm run dev` reinicia a API quando o código muda. Para executar o código compilado, use `npm run build` e `npm start`. `GET /` confirma que a API está respondendo. A API de caixa funciona sem autenticação e deve ficar em uma rede restrita até que haja controle de acesso.

## Endpoints

IDs são UUIDs. A API recebe JSON e responde com `400` para entradas inválidas, `404` para recursos ausentes, `409` para conflitos de negócio e `500` para falhas inesperadas.

| Método e caminho | Uso |
| --- | --- |
| `POST /categories` | Cria categoria, com `name` |
| `GET /categories` | Lista categorias |
| `POST /clients` | Cria cliente, com `username` e `telephone` |
| `GET /products` | Lista produtos |
| `GET /products/category/:categoryId` | Lista produtos da categoria |
| `POST /products` | Cria produto, com `name`, `price`, `categoryId` e, opcionalmente, `description` e `banner` |
| `PUT /products/:id` | Atualiza `price`, `categoryId`, `description` ou `banner` |
| `DELETE /products/:id` | Exclui um produto sem vínculo com itens de comandas |
| `POST /orders` | Abre a comanda, com `type`, `table`, `name` e `clientId` conforme o atendimento |
| `POST /orders/item` | Lança um item, com `orderId`, `productId` e `amount` |
| `PATCH /orders/item/:id` | Altera a quantidade do item, com `amount` |
| `DELETE /orders/item/:id` | Remove o item |
| `POST /orders/:id/payments` | Registra um pagamento, com `amount` em reais e `method`. Retorna a comanda com os saldos atualizados no campo `order` |
| `PUT /orders/finish/:id` | Fecha a comanda com saldo zero |
| `PUT /orders/:id/cancel` | Cancela a comanda aberta, com `cancelReason` opcional |
| `GET /orders/:id/detail` | Consulta a comanda, os itens, os pagamentos e os saldos |
| `GET /orders` | Consulta o histórico, com filtros `status` e `type`, da comanda mais recente para a mais antiga. Aceita `limit` de 1 a 100, padrão 50, e `offset` a partir de 0 |

Os detalhes incluem `status`, `type`, `table`, `items[].unitPrice`, `payments`, `total`, `paid`, `remaining` e as datas. `total`, `paid` e `remaining` são números JSON. `payments[].amount` é uma string decimal de duas casas, como `"50.00"`. O resumo abaixo representa uma comanda de R$ 200,00, após receber R$ 50,00 em PIX e R$ 80,00 no crédito.

```json
{ "total": 200, "paid": 130, "remaining": 70 }
```

## Regras de negócio

- Uma comanda nasce `OPEN`. `DINE_IN` exige o número da mesa. `DELIVERY` e `TAKEOUT` aceitam mesa omitida ou `null`. Quando `type` é omitido, a API usa `DINE_IN`. `status` e o antigo `draft` saíram do corpo de abertura.
- Cada lançamento copia `Product.price` para `OrderItem.unitPrice`. A soma usa `amount × unitPrice` e é arredondada em centavos no fim. Alterar a quantidade mantém o preço do lançamento. Se o histórico mostrar `items[].product.price`, esse campo é o preço atual do cardápio.
- Pagamentos `CASH`, `PIX`, `DEBIT` e `CREDIT` entram como lançamentos separados. O valor deve ser positivo e caber no saldo. Para dinheiro, informe o valor aplicado à conta após o troco. Os itens permanecem registrados integralmente.
- Somente `OPEN` permite alterar itens ou receber pagamentos. Se a edição deixar o total abaixo do valor já pago, a API recusa a operação. O fechamento exige `remaining = 0` e registra `closedAt`.
- Cancelar muda o estado para `CANCELED` e registra `canceledAt` e, se fornecido, `cancelReason`. Os itens e pagamentos ficam no histórico. Se houve recebimento, o estorno é tratado fora da API.
- As mutações executam em transações do Prisma e bloqueiam a linha da comanda enquanto verificam o status e o saldo. Isso impede que dois pagamentos concorrentes consumam o mesmo saldo.

## Migrations e dados existentes

Use `npx prisma migrate status` para conferir as migrations e `npx prisma migrate deploy` para aplicar as pendentes. Em um banco existente, faça backup e teste a atualização em uma cópia. A estrutura nova entra em vigor junto com a versão TypeScript.

A migration `20261209000000_cashier_mvp` conserva as comandas, os itens e os preços históricos. Ela converte `canceled`, `cancelled` e `cancelado` para `CANCELED`, inclusive com `draft=false`. Converte `closed`, `concluido`, `concluído`, `delivered` ou `draft=false` para `CLOSED`. Os demais registros viram `OPEN`. Como o tipo de atendimento antigo era desconhecido e a mesa era obrigatória, as comandas antigas viram `DINE_IN` com o valor de mesa original. A migration não gera pagamentos nem datas de fechamento ou cancelamento para os registros anteriores. Por isso, uma venda legada `CLOSED` pode aparecer com saldo pendente no histórico.

A migration antiga `20261001005442_add_unit_price_to_order_item` continua no histórico. Se ainda estiver pendente e já houver itens no banco, a adição da coluna obrigatória pode falhar. Nesse cenário, prepare a coluna em uma cópia, preencha `unitPrice` com valores históricos verificáveis e valide o resultado antes de impor `NOT NULL`. Reconcilie a migration no Prisma somente depois de conferir que a coluna corresponde ao SQL original. [Guia de correção de migrations do Prisma](https://www.prisma.io/docs/orm/prisma-migrate/workflows/patching-and-hotfixing)

`Payment.amount` usa `Decimal(12,2)`. `Product.price` e `OrderItem.unitPrice` continuam `Float` e entram nos cálculos como `Prisma.Decimal`. Uma futura conversão das colunas antigas exige conferir precisão, valores fora da faixa e totais com dados de produção em uma cópia.

## Testes

```sh
npm run build
npm run typecheck
npm test
npx prisma validate
npm run test:integration
```

`npm test` verifica validações HTTP e cálculos sem banco. A integração usa `TEST_DATABASE_URL`, cria schemas temporários e os remove ao final. Ela cobre o fluxo real de caixa pela API, a concorrência de pagamentos e a atualização de uma base com dados legados.

## Estrutura

```text
src/
  server.ts       Inicialização HTTP
  app.ts          Configuração do Express
  routes/         Rotas HTTP
  controllers/    Validação e respostas
  services/       Regras de negócio e operações Prisma
  validation/     Schemas Zod compartilhados
  middleware/     Tratamento de erros
  lib/            Prisma Client e cálculo financeiro
prisma/           Schema Prisma e migrations PostgreSQL
test/             Testes HTTP e de integração
```
