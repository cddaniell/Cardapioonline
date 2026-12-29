import type { Metadata } from 'next';
import Link from 'next/link';
import { getBrand, getCompany } from '@/server/settings';
import { formatDocument } from '@/lib/cpf';
import { TERMS_UPDATED_LABEL, TERMS_VERSION } from '@/lib/legal';
import { Highlight, LegalDoc } from '@/components/legal/doc';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Política de privacidade' };

const th = 'border-b border-stone-200 px-2 py-2 text-left font-semibold dark:border-stone-800';
const td = 'border-b border-stone-100 px-2 py-2 align-top dark:border-stone-800';

export default async function PrivacyPage() {
  const [brand, company] = await Promise.all([getBrand(), getCompany()]);
  const nome = brand.nome;
  const empresa = company.razaoSocial ?? nome;
  const doc = company.cnpj ? `${company.cnpj.length === 14 ? 'CNPJ' : 'CPF'} ${formatDocument(company.cnpj)}` : null;
  const canal = company.emailPrivacidade ?? brand.emailSuporte;

  return (
    <LegalDoc title="Política de privacidade" updated={TERMS_UPDATED_LABEL} version={TERMS_VERSION}>
      <Highlight>
        <p><strong>Resumo:</strong> usamos os dados só para fazer o sistema funcionar, cobrar a assinatura, manter a segurança e cumprir a lei. Não vendemos dados. Não usamos os dados dos clientes das lojas para publicidade nem para treinar inteligência artificial. Você pode pedir para ver, corrigir ou apagar seus dados {canal ? <>pelo e-mail <a className="underline" href={`mailto:${canal}`}>{canal}</a></> : 'pelos canais do rodapé do site'}.</p>
      </Highlight>

      <h2 id="quem">1. Quem cuida dos seus dados</h2>
      <p>Esta política explica como <strong>{empresa}</strong>{doc ? `, ${doc}` : ''}{company.endereco ? `, com sede em ${company.endereco}` : ''}, responsável pela plataforma {nome}, trata dados pessoais, conforme a Lei Geral de Proteção de Dados (LGPD, Lei 13.709/2018) e o Marco Civil da Internet (Lei 12.965/2014).</p>
      <p><strong>Canal de privacidade:</strong> {canal ? <a className="underline" href={`mailto:${canal}`}>{canal}</a> : 'pelos canais do rodapé do site'}{company.encarregado ? <>. Encarregado pelo tratamento de dados: <strong>{company.encarregado}</strong></> : ''}. Por esse canal você exerce seus direitos, tira dúvidas e a Autoridade Nacional de Proteção de Dados (ANPD) fala com a gente.</p>

      <h2 id="papeis">2. Quem decide sobre cada dado</h2>
      <ul>
        <li><strong>Contas das lojas</strong> (dono e funcionários): o {nome} é o <strong>controlador</strong>, ou seja, decide como esses dados são usados.</li>
        <li><strong>Conta de cliente</strong> (quem pede pelo cardápio online): o {nome} é o <strong>controlador</strong> dos dados da conta (nome, e-mail, telefone, senha protegida, aceite dos termos e registros de acesso).</li>
        <li><strong>Clientes que fazem pedidos nas lojas</strong>: cada <strong>loja é a controladora</strong> dos dados dos seus clientes. O {nome} é o <strong>operador</strong>: guarda e processa esses dados em nome da loja, só para prestar o serviço, seguindo as instruções dela (art. 39 da LGPD). Pedidos sobre esses dados devem ir para a loja; se chegarem até nós, encaminhamos.</li>
      </ul>

      <h2 id="dados">3. Quais dados tratamos, para quê e com qual base legal</h2>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead><tr><th className={th}>Dados</th><th className={th}>Para quê</th><th className={th}>Base legal (LGPD, art. 7º)</th></tr></thead>
          <tbody>
            <tr><td className={td}>Do dono e dos funcionários: nome, e-mail, telefone, WhatsApp, senha (guardada só como código irreversível), função na equipe.</td><td className={td}>Criar e proteger a conta, dar acesso ao painel, avisos sobre o serviço.</td><td className={td}>Execução de contrato (V).</td></tr>
            <tr><td className={td}>Da loja e da assinatura: nome do estabelecimento, endereço, horários, plano, nome ou razão social e CPF/CNPJ de cobrança, faturas e pagamentos.</td><td className={td}>Prestar o serviço, cobrar a mensalidade, emitir documentos fiscais, cobrar valores em atraso.</td><td className={td}>Execução de contrato (V), obrigação legal (II) e exercício de direitos (VI).</td></tr>
            <tr><td className={td}>Registros de acesso: endereço IP, data, hora, navegador, ações importantes no painel (auditoria) e aceites dos termos.</td><td className={td}>Segurança, prevenção a fraude, prova de aceite e de atos praticados, cumprimento do Marco Civil.</td><td className={td}>Obrigação legal (II), legítimo interesse (IX) e exercício de direitos (VI).</td></tr>
            <tr><td className={td}>Da conta de cliente: nome, e-mail, telefone, senha (guardada só como código irreversível), aceite dos termos do cliente, lista dos próprios pedidos e bloqueios aplicados por lojas.</td><td className={td}>Criar a conta, identificar quem pede, mostrar os pedidos ao cliente, prevenir trote, calote e golpe, e guardar prova do aceite.</td><td className={td}>Execução de contrato (V), legítimo interesse na prevenção a fraude (IX), exercício de direitos (VI) e obrigação legal (II).</td></tr>
            <tr><td className={td}>Dos clientes das lojas: nome, telefone, endereço e localização de entrega, itens, valores, forma de pagamento, observações, avaliação do pedido e preferências de mensagens.</td><td className={td}>Receber, preparar, entregar e acompanhar o pedido; atendimento da loja; programa de pontos e cupons da loja.</td><td className={td}>Definida pela loja (controladora); em geral, execução de contrato com o cliente (V).</td></tr>
            <tr><td className={td}>Conversas no WhatsApp da loja (quando a loja liga o robô): mensagens trocadas, e o texto transcrito de áudios.</td><td className={td}>Responder ao cliente, montar e acompanhar pedidos.</td><td className={td}>Definida pela loja (controladora).</td></tr>
          </tbody>
        </table>
      </div>
      <p>Não pedimos dados sensíveis (como saúde, religião ou biometria). Se alguém escrever esse tipo de informação numa observação de pedido, ela é tratada só para atender aquele pedido.</p>

      <h2 id="compartilhamento">4. Com quem compartilhamos</h2>
      <p>Não vendemos nem alugamos dados. Compartilhamos só o necessário com fornecedores que nos ajudam a prestar o serviço (suboperadores), com contratos e regras de segurança deles:</p>
      <ul>
        <li><strong>Google Cloud / Firebase</strong> (hospedagem do site, servidores nos EUA), <strong>Supabase</strong> (banco de dados, servidores nos EUA) e o serviço de armazenamento de fotos.</li>
        <li><strong>Asaas</strong> (Brasil): cobranças Pix das lojas e, quando ligada, a cobrança da mensalidade.</li>
        <li><strong>Meta / WhatsApp</strong>: envio e recebimento de mensagens, quando a loja conecta o WhatsApp.</li>
        <li><strong>Anthropic</strong> (EUA): quando a loja liga as respostas com inteligência artificial, o texto da conversa é enviado só para escrever a resposta. Nome e telefone do cliente não são enviados. Pelos termos comerciais da Anthropic, esses dados não são usados para treinar os modelos dela.</li>
        <li><strong>Google Speech-to-Text</strong> (EUA): áudios enviados ao robô viram texto; guardamos só o texto, não o áudio.</li>
        <li><strong>Provedor de e-mail</strong> (Gmail ou Resend): e-mails de confirmação, recuperação de senha e avisos.</li>
        <li><strong>Login com Google</strong>: só se você escolher entrar com a conta Google.</li>
        <li><strong>OpenStreetMap</strong>: o mapa de entrega carrega imagens do mapa direto do OpenStreetMap, que recebe o IP de quem abre o mapa.</li>
        <li><strong>Autoridades</strong>: quando a lei ou uma ordem judicial exigir, ou para proteger direitos do {nome} em processo.</li>
        <li><strong>Em caso de venda ou fusão da empresa</strong>, os dados podem ser transferidos ao sucessor, que fica obrigado a esta política.</li>
      </ul>

      <h2 id="internacional">5. Transferência para outros países</h2>
      <p>Alguns fornecedores guardam ou processam dados fora do Brasil, principalmente nos EUA. Essas transferências seguem o art. 33 da LGPD e a Resolução CD/ANPD 19/2024, com fornecedores que adotam cláusulas contratuais e medidas de segurança compatíveis com a LGPD.</p>

      <h2 id="prazos">6. Por quanto tempo guardamos</h2>
      <ul>
        <li><strong>Registros de acesso</strong> (IP, data e hora): pelo menos 6 meses, como exige o art. 15 do Marco Civil; podem ser guardados por mais tempo para segurança, defesa em processos ou por ordem de autoridade.</li>
        <li><strong>Aceites dos termos e auditoria</strong>: enquanto a conta existir e, depois, pelo prazo em que possam ser necessários como prova (até 10 anos, prazo geral do art. 205 do Código Civil).</li>
        <li><strong>Faturas e pagamentos</strong>: pelo prazo da legislação fiscal (em geral, 5 anos).</li>
        <li><strong>Registros de incidentes de segurança</strong>: pelo menos 5 anos, como exige a Resolução CD/ANPD 15/2024.</li>
        <li><strong>Conversas do WhatsApp</strong>: apagadas automaticamente depois de 90 dias.</li>
        <li><strong>Pedidos dos clientes das lojas</strong>: enquanto a loja usar a plataforma, ou até a loja ou o cliente pedir a exclusão. Ao apagar, nome, telefone, endereço e observações saem do pedido; ficam os valores e os itens, que a loja precisa para as contas dela.</li>
        <li><strong>Conta de cliente excluída</strong>: nome, e-mail, telefone e senha são apagados na hora. Ficam o registro do aceite dos termos e os pedidos já feitos com as lojas, pelo tempo em que possam ser necessários como prova ou por obrigação legal.</li>
        <li><strong>Conta cancelada</strong>: os dados ficam pelo menos 90 dias para exportação ou reativação; depois, podem ser apagados ou anonimizados, salvo o que a lei obriga a guardar.</li>
      </ul>

      <h2 id="direitos">7. Seus direitos</h2>
      <p>Pela LGPD (art. 18), você pode pedir: confirmação de que tratamos seus dados; acesso; correção; anonimização, bloqueio ou eliminação de dados desnecessários ou tratados em desacordo com a lei; portabilidade; informação sobre com quem compartilhamos; revisão de decisões automatizadas; e, quando o tratamento depender de consentimento, revogar o consentimento. Você também pode reclamar à ANPD.</p>
      <ul>
        <li><strong>Donos e funcionários das lojas:</strong> peça pelo canal de privacidade (item 1). Para segurança, podemos confirmar sua identidade antes de responder. Respondemos em até 15 dias.</li>
        <li><strong>Clientes que fizeram pedido numa loja:</strong> na página de cada loja (link “Seus dados e privacidade”) você pede para ver ou apagar os dados dos seus pedidos. A loja recebe o pedido, confirma com você pelo WhatsApp e responde em até 15 dias.</li>
      </ul>
      <p>Alguns dados podem continuar guardados mesmo depois de um pedido de exclusão, quando a lei obriga ou para a defesa de direitos (art. 16 da LGPD).</p>

      <h2 id="seguranca">8. Segurança</h2>
      <ul>
        <li>Conexão criptografada (HTTPS) em todo o site.</li>
        <li>Senhas guardadas só como código irreversível (hash); o acesso administrativo exige verificação em duas etapas.</li>
        <li>Os dados de cada loja ficam separados no banco: uma loja não tem acesso aos dados de outra.</li>
        <li>Ações sensíveis ficam registradas em auditoria; tentativas repetidas de login são bloqueadas.</li>
        <li>Acesso interno só por quem precisa, para dar suporte, e com registro.</li>
      </ul>
      <p>Nenhum sistema é 100% invulnerável. Se algo der errado, agimos rápido para conter o problema.</p>

      <h2 id="incidentes">9. Se houver um incidente de segurança</h2>
      <p>Se um incidente puder trazer risco ou dano relevante às pessoas, avisamos a ANPD e as pessoas afetadas no prazo da Resolução CD/ANPD 15/2024 (3 dias úteis a partir de quando soubermos que dados pessoais foram afetados), dizendo o que aconteceu, quais dados e o que estamos fazendo. Quando os dados forem de clientes de uma loja, avisamos também a loja, que é a controladora. Todo incidente fica registrado por pelo menos 5 anos.</p>

      <h2 id="cookies">10. Cookies e dados guardados no navegador</h2>
      <ul>
        <li><strong>Cookies de sessão</strong>: mantêm você logado no painel ou na sua conta de cliente. São essenciais; sem eles o login não funciona.</li>
        <li><strong>Armazenamento local do navegador</strong>: guarda o carrinho de compras, o tema claro/escuro, preferências do painel e pedidos do PDV que ainda não foram enviados quando a internet cai. Fica só no seu aparelho.</li>
        <li><strong>Avisos no celular (só equipe da loja, se ativar)</strong>: guardamos o endereço de aviso que o navegador do aparelho fornece, para avisar quando um cliente pedir atendente. Não inclui localização nem contatos. Desligar os avisos, ou desinstalar o app do aparelho, apaga esse registro.</li>
      </ul>
      <p>Não usamos cookies de publicidade nem de rastreamento de terceiros.</p>

      <h2 id="criancas">11. Crianças e adolescentes</h2>
      <p>O painel do {nome} é uma ferramenta para empresas e só pode ser usado por maiores de 18 anos. O cardápio das lojas é aberto ao público e não é direcionado a crianças. Para pedir, é preciso criar uma conta de cliente declarando ter 18 anos ou mais; menores devem pedir por meio dos pais ou responsáveis. A venda de bebida alcoólica é proibida para menores de 18 anos, e a loja deve conferir a idade na entrega ou retirada.</p>

      <h2 id="ia">12. Decisões automáticas e inteligência artificial</h2>
      <p>O {nome} não toma decisões automáticas que afetem seus direitos, como negar crédito. O robô do WhatsApp responde perguntas e ajuda a montar pedidos, e a loja pode assumir a conversa a qualquer momento. Você pode pedir para falar com uma pessoa da loja.</p>

      <h2 id="mudancas">13. Mudanças nesta política</h2>
      <p>Podemos atualizar esta política. A data e a versão ficam no topo da página. Mudanças relevantes são avisadas pelo e-mail ou pelo painel e pedem um novo aceite antes de continuar usando a plataforma. Veja também os <Link href="/termos" className="underline">termos de uso</Link>.</p>
    </LegalDoc>
  );
}
