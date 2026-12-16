# Login Google

Configure um cliente OAuth Web no Google Cloud, com URI de redirecionamento exata APP_URL/auth/google/callback. No ambiente do site, configure GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET; jamais publique o segredo. A integração fica invisível até configurada.

Nesta primeira etapa, usuários comuns entram com senha e vinculam o Google em Minha conta, usando o mesmo e-mail verificado. Depois podem entrar pelo Google. Não cria contas automaticamente, não vincula por e-mail sozinho e não aceita contas administrativas. MFA administrativo permanece intacto. Cadastro novo com Google e desvinculação exigem uma etapa adicional com aceite de termos e validação de telefone.

Antes de publicar, teste vinculação, login, conta diferente, usuário bloqueado, state incorreto, callback repetido e ausência de credenciais, em ambiente de teste. Não migre banco real antes de CI e backup.
