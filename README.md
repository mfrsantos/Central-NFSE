# ERP Vaccinar TI

Sistema de controle de contas a pagar para a empresa Vaccinar, focado no departamento de TI.

## Funcionalidades

- **Autenticação**: Login com Firebase Auth
- **Gestão de Contas**: Adicionar, editar, remover notas de serviço e produto
- **Abas de lançamentos**: Alternar entre serviços e produtos mantendo filtros e totais gerais
- **Contratos com pedido AE**: Cadastrar pedidos únicos por fornecedor, acompanhar a validade e reutilizar o mesmo AE nos lançamentos enviados ao CSC
- **Filtros**: Por mês, ano, filial e busca por texto
- **Ações**: Enviar e-mails para processamento, aprovação de valores altos, replicar para próximo mês
- **Importação CSV**: Importar dados de notas via arquivo CSV
- **Relatórios**: Totais pendentes e enviados

## Estrutura do Projeto

- `index.html`: Interface principal
- `style.css`: Estilos CSS
- `app.js`: Ponto de entrada da aplicação
- `auth.js`: Gerenciamento de autenticação
- `data.js`: Operações com Firebase Database
- `ui.js`: Funções de interface e eventos
- `utils.js`: Utilitários (formatação, validação, parsing)
- `config.js`: Configurações e constantes

## Como Executar

1. Clone o repositório
2. Inicie um servidor local na pasta do projeto: `python -m http.server 8000`
3. Acesse `http://localhost:8000` no navegador

> Não abra `index.html` diretamente pelo sistema de arquivos (`file://`). O projeto usa módulos ES e imports do Firebase, que exigem uma origem HTTP para funcionar corretamente.

## Configuração Firebase

As configurações estão em `config.js`. Para produção, considere mover para variáveis de ambiente.
Ao publicar esta versão, publique também as regras atualizadas de `database.rules.json` para habilitar o acesso autorizado ao cadastro de contratos AE.

Para o botão de pedidos até R$ 10.000,00, configure o destinatário em `configuracao/emails/pedidosAte10Mil` no Realtime Database. O botão de aprovação existente atende valores acima de R$ 10.000,00. Ambos preparam um e-mail com lançamentos pendentes dos filtros selecionados, apenas quando têm número de pedido e vencimento válido preenchidos; as parcelas AE não são incluídas. Os botões aguardam as alterações na tabela serem salvas.

Os pedidos são separados por uma linha em branco, usando quebras simples no Outlook para evitar espaçamento irregular. Outros programas de e-mail podem apresentar as quebras de forma diferente.

No cadastro de contratos, informe o fornecedor, o pedido AE, início, duração e os dados mensais padrão. São criadas parcelas por competência (mês e ano), separadas das notas de serviço; o vencimento é informado manualmente em cada parcela. Meses anteriores ao mês do cadastro são **presumidos enviados**, identificados na tabela e podem ser revertidos para pendentes. Edite contratos antigos para informar os dados e gerar as parcelas; lançamentos manuais anteriores não são vinculados.

Na tabela de parcelas, aparece apenas a parcela correspondente ao mês e ano selecionados no topo. Ajuste os dados, informe o vencimento e prepare o e-mail. Após enviá-lo pelo aplicativo de e-mail, use **Marcar enviada**. O total de parcelas restantes representa as não marcadas como enviadas e não comprova pagamento. A validade do contrato é um controle separado, calculado a partir da data de início e da duração. Pedido, fornecedor, filial e vigência ficam bloqueados após a geração das parcelas; para uma nova vigência, cadastre outro contrato. A importação CSV não associa contratos AE automaticamente.

A filial exibida e usada no envio é a filial atual do contrato e não pode ser alterada na parcela. Se uma parcela antiga tiver outra filial salva, não há alteração em massa: a filial do contrato será gravada ao salvar, enviar ou marcar essa parcela como enviada. Se o contrato não tiver filial definida, edite-o para informá-la antes de tratar suas parcelas.

As parcelas AE não fazem parte do fluxo de aprovação de valores altos nem dos totais das notas de serviço.

Ao atualizar esta funcionalidade, publique primeiro as regras de `database.rules.json` no Realtime Database **central-notas-vaccinar-default-rtdb**. A exclusão de um contrato remove também suas parcelas, mas não altera lançamentos manuais antigos.

O mês e ano selecionados também definem a competência das novas notas manuais e importações CSV, a verificação de duplicidade e a limpeza. Notas antigas sem ano são consideradas de **2026**, sem alterar os registros existentes. Após atualizar a aplicação, todos os usuários devem recarregar a página antes de fazer novos lançamentos.

Nas abas de serviços e produtos, os vencimentos usam calendário. Em vencimentos antigos sem ano, o ano da competência é exibido como presumido; confirme ou altere a data para salvá-la completa. Até a confirmação, e-mails e cópias continuam usando o vencimento original. Datas antigas inválidas permanecem visíveis para correção.

## Melhorias Implementadas

- Refatoração em módulos ES6
- Tratamento de erros
- Validação de entrada (valores, datas)
- Indicadores de carregamento
- Configurações centralizadas
- Importação CSV funcional

## Tecnologias

- HTML5, CSS3, JavaScript ES6
- Firebase (Auth, Realtime Database)
- Font Awesome para ícones