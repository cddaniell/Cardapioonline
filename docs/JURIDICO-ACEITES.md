# Central jurídica — plano de implementação e revisão

Status: minutas não aprovadas, não publicar como contrato final.

## Identificação pendente
Razão social/nome civil, CPF/CNPJ aplicável, endereço, suporte, canal de privacidade, representante, condições de faturamento e pagamento, fornecedores e transferências internacionais. Revisar com advogado brasileiro e contador. Definir efetivamente quem recebe valores e emite documentos fiscais.

## Aceite eletrônico
Cadastro: caixas inicialmente desmarcadas, separadas para contrato/termos, ciência da privacidade e ciência das condições comerciais pelo responsável habilitado. Marketing facultativo separado. Login: apresentar novo aceite apenas se versão relevante pendente; não condicionar acesso a consentimento de marketing. Google deve usar o mesmo fluxo. Consumidor: resumo do pedido, fornecedor, valor total, entrega e regras antes de concluir; ciência de privacidade separada de marketing.

Criar documentos imutáveis versionados com conteúdo integral, hash, data de vigência e aprovação; armazenar eventos de aceite por usuário/documento/versão, data do servidor, contexto, identificação mínima de evidência, origem e versão da interface. Preservar aceites antigos sem inferir aceites novos. Não guardar senha ou token. Proteger dados por autorização, retenção e trilha de auditoria; exportar comprovante ao titular. Validar no servidor. Bloquear operação comercial sujeita a novo contrato quando necessário, mantendo acesso a suporte, direitos, exportação e encerramento. Não exigir aceite de cobrança por funcionário sem representação. Não aceitar em nome da loja pelo modo suporte.

## Administração
Central jurídica para editar rascunho, revisar, aprovar, publicar versão, comparar alterações, consultar aceites e exportar comprovantes, com MFA e auditoria. Não editar retroativamente documentos aceitos. Alteração de taxa não retroativa; registrar perfil comercial aceito e vigência.

## Testes
Cadastro sem aceite obrigatório, aceite separado, marketing recusado, versão alterada, login Google, usuário existente, funcionário, modo suporte, checkout sem conta, exportação e isolamento. Não liberar documentos finais nem novas exigências até revisão jurídica e testes.

## Fontes legais
LGPD Lei 13.709/2018 arts. 6–9, 18, 33, 42–48; Marco Civil Lei 12.965/2014 arts. 7 e 15; CDC Lei 8.078/1990; Decreto 7.962/2013. Verificar normas atuais de pagamentos, fiscais e ANPD de acordo com o modelo efetivo.
