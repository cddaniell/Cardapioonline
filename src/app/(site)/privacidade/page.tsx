import type { Metadata } from 'next';
import { getBrand } from '@/server/settings';

export const metadata: Metadata = { title: 'Política de privacidade' };

export default async function PrivacyPage() {
  const { nome, emailSuporte } = await getBrand();
  return (
    <article className="mx-auto max-w-3xl space-y-4 px-4 py-16 [&_h2]:mt-8 [&_h2]:text-lg [&_h2]:font-semibold">
      <h1 className="text-3xl font-bold">Política de privacidade</h1>
      <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">Modelo inicial alinhado à LGPD. Deve ser revisado por advogado e completado com a identificação do controlador e do encarregado (DPO) antes do uso comercial.</p>
      <h2>Quais dados tratamos</h2><p>Dos responsáveis por estabelecimentos: nome, e-mail, telefone e dados da empresa. Dos consumidores que fazem pedidos: nome, telefone, endereço de entrega e itens do pedido.</p>
      <h2>Papéis</h2><p>{nome} é controladora dos dados das contas dos estabelecimentos. Para os dados dos consumidores, cada estabelecimento é o controlador e {nome} atua como operadora.</p>
      <h2>Finalidade</h2><p>Prestar o serviço, processar pedidos, cobrar a assinatura, prevenir fraudes e cumprir obrigações legais.</p>
      <h2>Robô do WhatsApp</h2><p>Se a loja usar o robô do WhatsApp, as mensagens trocadas com ela ficam guardadas por até 90 dias. Quando a loja liga as respostas com inteligência artificial, o texto da conversa é enviado à Anthropic (Claude) só para escrever a resposta. Seu telefone e seu nome não são enviados. Se você mandar um áudio, ele é enviado ao Google (Speech-to-Text) só para virar texto; o sistema guarda apenas o texto, não o áudio.</p>
      <h2>Isolamento</h2><p>Os dados de cada estabelecimento ficam separados. Um estabelecimento não tem acesso aos dados de outro.</p>
      <h2>Segurança</h2><p>Senhas são armazenadas com hash, o acesso administrativo exige verificação em duas etapas e as ações sensíveis ficam registradas em auditoria.</p>
      <h2>Seus direitos</h2><p>Você pode pedir acesso, correção, portabilidade e exclusão dos seus dados{emailSuporte ? <> pelo e-mail <a className="underline" href={`mailto:${emailSuporte}`}>{emailSuporte}</a></> : ' pelos canais de suporte'}. Alguns dados podem ser mantidos pelo prazo exigido em lei.</p>
      <h2>Se você fez pedido em uma loja</h2><p>Na página de cada loja (link “Seus dados e privacidade”) você pode pedir para ver ou apagar os dados dos seus pedidos. A loja recebe o pedido, confirma com você pelo WhatsApp e responde em até 15 dias. Ao apagar, seu nome, telefone, endereço e observações saem dos pedidos; ficam só os valores e itens, que a loja precisa para as contas dela.</p>
    </article>
  );
}
