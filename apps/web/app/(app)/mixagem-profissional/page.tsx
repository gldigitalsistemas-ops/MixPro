import { ProView } from "@/components/pro/pro-view";

export const metadata = {
  title: "Mixagem profissional",
  description: "Mixagem feita à mão por um engenheiro de áudio. Envie as faixas, pague com PIX ou cartão e receba a música mixada.",
};

export default function ProPage() {
  return <ProView kind="mixagem" />;
}
