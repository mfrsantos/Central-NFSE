# ERP Vaccinar TI

Sistema de controle de contas a pagar para a empresa Vaccinar, focado no departamento de TI.

## Funcionalidades

- **Autenticação**: Login com Firebase Auth
- **Gestão de Contas**: Adicionar, editar, remover notas de serviço e produto
- **Contratos com pedido AE**: Cadastrar pedidos únicos por fornecedor, acompanhar a validade e reutilizar o mesmo AE nos lançamentos enviados ao CSC
- **Filtros**: Por mês, filial e busca por texto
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

No cadastro de contratos, informe o fornecedor, o pedido AE, a data de início e a duração em meses. O sistema calcula o fim previsto contando a data inicial como o primeiro dia de vigência. No lançamento manual, selecione o contrato para preencher o fornecedor e bloquear o número do pedido. A importação CSV não associa contratos AE automaticamente. O e-mail ao CSC identificará o campo como "Pedido AE" quando o contrato for selecionado no lançamento manual.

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