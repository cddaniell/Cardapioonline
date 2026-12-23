# Segurança e privacidade

## Implementado

| Controle | Como |
|---|---|
| Senhas | scrypt (N=16384, r=8, p=1) com sal por usuário; nunca em texto puro; mínimo de 10 caracteres com letras e números |
| Sessões | Token aleatório de 256 bits no cookie `__Host-sid` (HttpOnly, Secure, SameSite=Lax); só o hash SHA-256 fica no banco; expira em 14 dias; revogada no logout e em todas as sessões ao redefinir a senha |
| Enumeração de contas | Login gasta o mesmo tempo com e sem conta; recuperação de senha responde igual nos dois casos |
| Tokens de e-mail | Uso único, com hash no banco, validade de 24 h (verificação) e 30 min (redefinição) |
| MFA | TOTP (RFC 6238) obrigatório para superadmin e suporte; segredo cifrado com AES-256-GCM (`APP_ENCRYPTION_KEY`); verificação marcada por sessão |
| Rate limiting | Cadastro, login (por e-mail e por IP), recuperação de senha, MFA, criação de loja e pedido online (por IP e por telefone) |
| Pedido online | Preço, adicionais, taxa e total recalculados no servidor; total divergente não grava; chave de envio contra duplicidade; loja travada na numeração; link de acompanhamento assinado com HMAC (`APP_ENCRYPTION_KEY`), sem expor telefone |
| Painel de pedidos | Loja vem da sessão; cada ação confere permissão própria (ver, avançar, cancelar); pedido travado na mudança e situação conferida (sem sobrescrever o que outra pessoa fez); pedido de outra loja responde 404 no detalhe e na impressão; consulta de aviso só devolve números |
| Taxas e faturas | Taxa calculada no servidor na conclusão e congelada por trigger (nem a plataforma altera o valor); RLS: loja só lê faturas e créditos e não altera taxas; fechar mês, pagar e estornar só superadmin com MFA, com auditoria; fatura única por mês (sem duplicar) |
| CSRF | Server Actions do Next.js validam a origem da requisição; cookies SameSite=Lax |
| XSS | React escapa a saída; os únicos `dangerouslySetInnerHTML` são o SVG do QR Code gerado no servidor e o script fixo de tema |
| SQL Injection | Todas as consultas parametrizadas (`postgres.js` com template tags) |
| Acesso indevido a objetos (IDOR) | Tenant vem da sessão; RLS forçado; testes de acesso cruzado (unitário, integração e navegador) |
| Autorização | RBAC com permissões granulares e recursos do plano validados no servidor em cada ação |
| Auditoria | `audit_logs` somente inserção (trigger bloqueia UPDATE/DELETE); login, cadastro, MFA, publicação, suspensão etc. |
| Áudios do WhatsApp | Só com a IA da loja ligada e a escuta ativada pela plataforma; áudio de até 1 MB baixado pela API oficial da Meta, e o token da loja só vai para endereços de mídia da Meta (fbsbx.com, facebook.com, whatsapp.net) sem seguir redirecionamento; transcrição pelo Google com a conta de serviço do servidor (sem chave guardada); o áudio não é gravado, só o texto (com 🎤) por até 90 dias; aviso repetido não transcreve de novo; respeita o limite diário de IA |
| Cabeçalhos | HSTS, X-Frame-Options DENY, nosniff, Referrer-Policy, Permissions-Policy |
| Segredos | Somente em variáveis de ambiente do servidor; nenhuma chave em código cliente |
| Logs | Sem dados pessoais desnecessários; erros inesperados viram mensagem genérica para o usuário |
| Links de e-mail | Nunca vão para o log em produção. Só com `MAIL_LOG_LINKS=1` em `localhost` (desenvolvimento e CI); ignorado no Render |
| Monitoramento de erros | Tabela `app_errors` (só a plataforma lê, RLS forçado); mensagens limpas de e-mail, telefone, CPF, links e tokens antes de gravar; erros agrupados; tela `/admin/erros` |
| Upload de fotos | Tipo real conferido pela assinatura do arquivo (JPG, PNG, WebP; SVG recusado); até 8 MB e 40 megapixels; reprocessada com sharp (gira, remove EXIF/GPS, gera WebP 1200 px e 400 px); id aleatório; endereço público sem o tenant (`/midia/<id>-g.webp`); servida com `nosniff` |
| Pedido de teste e loja de demonstração | Pedido de teste só pelo painel (sessão + `pedidos.atualizar_status`), telefone fixo garantido por CHECK, nunca gera taxa; loja de demonstração recusa pedido no servidor, não só na tela; só o superadmin liga, com auditoria |
| Painel do administrador | Só superadmin/suporte com MFA; modo suporte só para superadmin, 60 min, motivo obrigatório, faixa visível e auditoria de entrada/saída; abrir pedidos e clientes registra `admin.viu_*` (sem copiar dados pessoais para a auditoria); configurações mostram só a situação das integrações, nunca valores de chaves |
| Pix online (Asaas) | Chave de API da loja criptografada (`APP_ENCRYPTION_KEY`) e nunca devolvida ao navegador (nem em erro: `runAction` não ecoa campos `key`/`token`/`secret`); aviso com URL e token próprios por loja, token guardado só como SHA-256 e comparado em tempo constante; o pagamento é sempre conferido na API do Asaas, nunca só pelo corpo do aviso; cada aviso gravado com chave única (sem processamento duplo); aviso de uma loja não mexe em cobrança de outra; "Já paguei" limitado a 6 por minuto por pedido e só com o link assinado; CPF vai só para o Asaas; `ASAAS_BASE_URL` (teste) é ignorado no Render |
| Funcionários | Acesso criado pelo dono ou gerente com senha inicial guardada em scrypt; e-mail que já tem conta é só vinculado (senha não muda); ninguém mexe no proprietário nem em si mesmo; gerente só pelo proprietário; desativar encerra o acesso à loja; auditoria `funcionario.*` sem nome nem e-mail |
| Troca de senha logada | Pede a senha atual, até 5 tentativas em 15 min, encerra as outras sessões e registra `usuario.senha_trocada` |
| Zonas de entrega | No modo por zona a taxa sai da zona calculada no servidor pela localização do pedido; a zona enviada pelo navegador é ignorada; fora de todas as zonas a entrega é recusada; polígono e raio validados (limites de pontos, área e distância); até 50 zonas por loja; auditoria `loja.zona_*` e `loja.modo_entrega` |
| E-mail pelo Gmail | Senha de app do Google (nunca a senha da conta) guardada como segredo no servidor; conexão TLS na porta 465; nome do remetente sem aspas nem quebras de linha (sem injeção de cabeçalho); erro de envio registrado sem detalhes do servidor; os links de senha e confirmação continuam de uso único e com validade |
| IA do robô do WhatsApp | Chave da Anthropic só no servidor (segredo); a loja liga por conta própria (auditado); vai para a IA só o texto da conversa e os dados públicos da loja, nunca telefone nem nome do cliente; a IA não tem ferramentas nem acesso ao banco, só devolve texto; links de outros sites são apagados da resposta; não anota pedido (preço sempre conferido no checkout); limite por loja e por cliente por dia; botões e pedido de atendente seguem regras fixas; falha da IA cai no robô de botões |
| Backup | Cópias criptografadas (AES-256, PBKDF2 200 mil iterações), senha só nos segredos do GitHub; cada cópia é restaurada e conferida; RLS preservado na cópia; restauração só em banco vazio e numa transação |
| Robô do WhatsApp | Endereço de aviso por loja; assinatura `X-Hub-Signature-256` conferida com a chave secreta do app da loja (comparação em tempo constante) e número conferido; token de verificação por loja; segredos criptografados e nunca devolvidos à tela; avisos repetidos ignorados; limite de respostas por minuto; "Meu pedido" só mostra pedidos do próprio número que mandou a mensagem (o WhatsApp confirma o número); dados apagados em 90 dias e no pedido de exclusão (LGPD); auditoria sem conteúdo |
| Link do cardápio | Troca só com `loja.configurar`; disponibilidade conferida no servidor (links atuais e antigos de todas as lojas) e garantida pelas chaves únicas do banco; link antigo não pode ser tomado por outra loja (evita golpe com cartaz/QR Code antigo); limite de 3 trocas em 30 dias; auditado |
| Estoque | Ações exigem `estoque.gerenciar` e o recurso do plano; produto conferido na loja da sessão; baixa calculada no servidor (nunca pelo navegador), com trava por produto; pedido online recusado quando falta; movimentações com RLS; auditoria `estoque.*` só com quantidade |
| Relatórios, clientes e financeiro | Exportar clientes (nome e WhatsApp) só com `clientes.exportar`; planilhas protegidas contra fórmula; exportações auditadas só com a contagem; despesas com RLS e auditoria `financeiro.*` (valor e categoria, sem a descrição); financeiro exige o recurso do plano também nas ações |
| Edição de pedido | Permissão por parte (itens `pedidos.criar`, valores `descontos.aplicar`, demais `pedidos.atualizar_status`); pedido travado (`FOR UPDATE`) e versão conferida (sem salvar por cima); preço de item novo do cardápio do banco; total conferido pelo banco; Pix pago não muda de valor nem forma; só pedido em andamento; histórico `order_changes` com RLS e auditoria `pedido.editado` sem dados pessoais. Desconto reduz a base da taxa da plataforma: fica registrado com motivo e quem deu |
| Reajuste de preços em massa | Exige `precos.alterar`; categoria conferida como da loja (tenant da sessão); produtos e tamanhos travados (`FOR UPDATE`); limites no servidor (até 300% de aumento, menos de 100% de redução, até R$ 1.000); tudo-ou-nada se algum preço ficaria negativo; auditoria `cardapio.precos_em_massa` |
| Supabase + Firebase | Usuário do banco do site `cardapio_app` sem superusuário nem BYPASSRLS (o `postgres` do Supabase ignora o RLS, por isso não é usado pelo site); tabelas no schema `cardapio`, fora da API pública (PostgREST só expõe `public`); senha gerada fora do Supabase e enviada só como verificação SCRAM; segredos no Cloud Secret Manager; conexão por TLS (`sslmode=require`); backup com o usuário `cardapio_backup` (só leitura, com BYPASSRLS porque o pooler descarta o escopo; credencial só nos segredos do GitHub e no Render) |
| Servidor próprio (Oracle) | Banco não exposto na internet (só dentro da máquina); site acessível só pelo Caddy (HTTPS); papel do banco sem superusuário nem BYPASSRLS (conferido no CI); senhas do banco geradas na máquina e guardadas com permissão 600; chave de criptografia nunca trocada depois de criada; acesso por chave SSH (segredo do GitHub), com opção de fixar a identidade do servidor (`ORACLE_KNOWN_HOSTS`); atualizações de segurança automáticas; backup criptografado fora da máquina |
| Caixa | `caixa.operar` para abrir e movimentar; `caixa.fechar` para fechar e ver o esperado (conferência cega para o operador); esperado calculado no servidor; um caixa aberto por loja garantido pelo banco; RLS; auditoria `caixa.*` só com valores |
| PWA e offline | Service worker só guarda arquivos estáticos públicos e a página `/offline`; nunca respostas do painel. Fila do PDV no aparelho (por loja), reenviada com a mesma chave de idempotência; preço e total conferidos de novo no servidor; venda de uma loja nunca é enviada logado em outra (fila separada por loja) |
| Cozinha | Só avança confirmado → em preparo → pronto (sem pular nem voltar), com trava do pedido e conferência da situação vista; exige `cozinha.operar` ou `pedidos.atualizar_status` e o recurso do plano; auditoria `pedido.status_alterado` com marca `cozinha` |
| CSP | `Content-Security-Policy` com `default-src 'self'`, imagens só do site e do OpenStreetMap, `object-src`/`frame-src 'none'`, `frame-ancestors 'none'`, `form-action`/`base-uri 'self'`. Limite: `script-src` permite inline (Next sem nonce); migrar para nonce exige renderização dinâmica de todas as páginas. Teste E2E falha se a CSP bloquear algo |
| Confirmação de e-mail | Exigida para publicar só quando o envio está ativo (`emailDeliveryActive`), para não travar contas sem e-mail configurado |
| Revisão 0.39.0: IP do visitante | `X-Forwarded-For` lido de trás para frente com `TRUSTED_PROXY_HOPS` (o visitante não consegue inventar outro IP para fugir do limite de login/pedidos); `/api/ping` só conta os endereços. Revisão: RLS forçado em todas as 49 tabelas com loja (as 12 sem RLS são globais, sem dado de loja); papéis `anon`/`authenticated` do Supabase sem acesso ao schema `cardapio`; cabeçalhos HSTS, CSP, X-Frame-Options e nosniff em produção; `npm audit` sem falhas; nenhum segredo no repositório |
| Entregas: localização obrigatória e mensagem do entregador | A exigência da localização é conferida no servidor (não só na tela); ligar/desligar só com `loja.configurar` e auditado (`loja.localizacao_obrigatoria`). A mensagem do entregador é montada na tela da loja e enviada pelo WhatsApp do próprio funcionário (nenhum serviço novo); o QR da rota é gerado no servidor, sem serviço externo |
| WhatsApp: passo a passo e personalidade | "Testar conexão" usa o token salvo no servidor (nunca volta para a tela) e só com `integracoes.gerenciar`; auditoria `whatsapp.conexao_testada` e `whatsapp.ia_personalizada` (só o tom e se tem nome). Nome do atendente: até 40 letras, números e espaços, filtrado de novo antes de ir para a IA; a IA continua proibida de dizer que é uma pessoa |
| Marca NextMenu | Só textos, imagens e cores. Migration 0035 muda apenas nome e cor da marca, e só quando ainda são os antigos; não mexe em IDs, chaves, webhooks nem variáveis. Arquivos da marca são estáticos e públicos, sem dados |
| Avaliações | Só pelo link assinado do pedido, pedido concluído e não teste, até 30 dias, uma por pedido (chave primária) e limite de 5 tentativas por minuto. RLS ENABLE + FORCE. Comentário nunca é público (só no painel, com `clientes.visualizar`) e é apagado na exclusão LGPD; o cardápio mostra só média e quantidade, a partir de 3. Auditoria `avaliacao.recebida` só com a nota |
| Peça de novo | Último pedido guardado só no aparelho do cliente (localStorage), com ids e quantidades, sem nome, telefone ou endereço; expira em 90 dias. Preço e disponibilidade conferidos de novo na vitrine e no servidor |
| Tema das páginas do cliente | `/loja/*` e `/pedido/*` sempre claros (script do layout antes da pintura e `LightPage` na navegação); sem efeito em permissões ou dados |
| Funções do banco | Funções de gatilho com `search_path = pg_catalog` (migration 0033). `app_tenant_id()` e `app_is_platform()` ficam sem SET para continuarem embutidas nas regras de RLS; só chamam funções nativas |

| Cardápio instalável e Google | Manifesto por loja só para loja publicada (404 em prévia), escopo `/loja/<slug>/`. Dados schema.org só com o que a página já mostra; `<` escapado no JSON para não fechar a tag script; fora de prévia e demonstração |
## Pendente (com fase)

- CSP com nonce (fase 2, junto com o cardápio completo).
- Webhooks: assinatura HMAC do provedor, idempotência por `(provider, external_id)`, rejeição de replays antigos (fase 2).
- Acesso assistido de suporte com justificativa, prazo e aviso ao estabelecimento (fase 2).
- Alertas de erro por e-mail ou celular (o registro de erros já existe; ver abaixo).
- Backups testados com restauração periódica (antes do lançamento comercial; passo a passo em `docs/PRODUCAO.md`).

## LGPD

- Minimização: o consumidor só informa o necessário para o pedido.
- Papéis: a plataforma é controladora dos dados das contas e operadora dos dados dos consumidores de cada loja.
- Direitos do titular (Etapa 7): o cliente pede acesso ou exclusão em `/loja/[slug]/privacidade` (limite por telefone e por IP, protocolo aleatório). A loja (controladora) atende em `/dashboard/privacidade` (permissão `loja.configurar`), depois de confirmar pelo WhatsApp. A exclusão anonimiza os pedidos (valores e itens ficam para a contabilidade) e a própria solicitação. A auditoria guarda o protocolo e a quantidade de pedidos, nunca o telefone. O admin vê só a contagem de pendentes e atrasados.
- Correção e portabilidade: a loja corrige ou envia os dados pelo WhatsApp; não há exportação automática ainda.
- Termos e política em `/termos` e `/privacidade` são **modelos** e precisam de revisão jurídica.

## Como reportar uma vulnerabilidade

Envie para o e-mail de suporte configurado na plataforma. Não abra issue pública.
