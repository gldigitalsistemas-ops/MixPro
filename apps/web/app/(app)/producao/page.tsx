import { ProView } from "@/components/pro/pro-view";

export const metadata = {
  title: "Produção musical",
  description: "Envie a sua guia (voz e violão ou só a voz) e um produtor transforma em música completa: arranjo, mixagem e master. Pague com PIX ou cartão.",
};

export default function ProducaoPage() {
  return <ProView kind="producao" />;
}
