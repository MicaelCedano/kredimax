import type { Metadata } from "next";
import { PublicInformationPage } from "@/components/ui/public-information-page";

export const metadata: Metadata = { title: "Eliminar mi cuenta de la app | KrediMax" };

// Página de solicitud de eliminación que Google Play exige para la app de clientes.
export default function DeleteAccountPage() {
  return (
    <PublicInformationPage title="Eliminar tu cuenta de la app KrediMax">
      <p>Puedes pedir que eliminemos tu cuenta de la app KrediMax para clientes, de KREDIMAX, sin tener la app instalada.</p>
      <section>
        <h2>Cómo pedirlo</h2>
        <p>
          Escríbenos a kredimaxrd@gmail.com o por WhatsApp al (829) 266-0404 con el asunto “Eliminar mi cuenta de la app”. Indica tu
          nombre completo y tu cédula. Para proteger tu cuenta, te pediremos confirmar tu identidad antes de eliminarla.
          Responderemos en un plazo de [PLAZO, por ejemplo 15 días hábiles].
        </p>
      </section>
      <section>
        <h2>Qué se elimina</h2>
        <p>
          Se eliminan tu acceso a la app: la clave, las sesiones abiertas y la configuración de tu cuenta en la app. No podrás volver
          a entrar con esa cédula hasta que pidas un acceso nuevo en la tienda.
        </p>
      </section>
      <section>
        <h2>Qué se conserva</h2>
        <p>
          Eliminar la cuenta de la app no cancela tus contratos ni las cuotas pendientes. Los datos de contratos, pagos y recibos se
          conservan durante [PLAZO] por obligaciones legales, contables y fiscales, y luego se eliminan o se anonimizan. Si tu
          financiamiento está saldado y quieres que también eliminemos esos datos cuando la ley lo permita, indícalo en tu mensaje.
        </p>
      </section>
    </PublicInformationPage>
  );
}
