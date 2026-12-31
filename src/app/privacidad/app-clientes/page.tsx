import type { Metadata } from "next";
import Link from "next/link";
import { PublicInformationPage } from "@/components/ui/public-information-page";

export const metadata: Metadata = { title: "Política de privacidad de la app KrediMax | KrediMax" };

// Política de la app de clientes (cliente-mobile-v2) para Google Play.
// Los textos entre corchetes los completa KrediMax antes de publicar la app.
export default function ClientAppPrivacyPage() {
  return (
    <PublicInformationPage title="Política de privacidad de la app KrediMax">
      <p>Última actualización: [FECHA DE PUBLICACIÓN]</p>
      <p>
        Esta política explica qué datos usa la app KrediMax para clientes, para qué los usa y qué puedes hacer con ellos. El
        responsable es KREDIMAX, RNC [RNC], con domicilio en Calle Duarte, esquina Dr. Teófilo Ferry #54, La Romana,
        República Dominicana. Puedes escribirnos a kredimaxrd@gmail.com o llamar al (829) 266-0404.
      </p>
      <section>
        <h2>Para qué sirve la app</h2>
        <p>
          La app permite a los clientes que ya tienen un financiamiento con KrediMax ver sus equipos financiados, el calendario de
          cuotas, los pagos realizados, los recibos y su nivel de cliente, y coordinar pagos por WhatsApp. La app no otorga
          préstamos ni recibe solicitudes de crédito; los contratos se firman en la tienda.
        </p>
      </section>
      <section>
        <h2>Datos que tú escribes</h2>
        <p>
          Para entrar escribes tu cédula y tu clave. Se envían cifradas a nuestros servidores solo para comprobar tu identidad o
          cambiar la clave. No guardamos tu clave en el teléfono. Al entrar, el teléfono guarda un código de sesión en el
          almacenamiento seguro de Android, que se borra al cerrar sesión.
        </p>
      </section>
      <section>
        <h2>Datos que la app muestra</h2>
        <p>
          La app consulta en nuestros servidores los datos de tu cuenta: nombre, cédula, teléfono, dirección, asesor, fecha de
          cliente, equipos financiados, número de contrato, cuotas, saldos, cargos por atraso, pagos, recibos y nivel de cliente
          con su crédito disponible. Estos datos ya forman parte de tu expediente con KrediMax; la app solo los muestra.
        </p>
      </section>
      <section>
        <h2>Lo que la app no usa</h2>
        <p>
          La app no pide permisos de contactos, fotos, cámara, micrófono, ubicación, SMS ni registro de llamadas. No usa
          publicidad, herramientas de analítica de terceros ni identificadores de publicidad.
        </p>
      </section>
      <section>
        <h2>Recibos y WhatsApp</h2>
        <p>
          Cuando pides un recibo, la app descarga el PDF desde nuestros servidores con un enlace temporal. Si eliges compartirlo, se
          crea un archivo temporal que se borra al terminar. Cuando tocas pagar por WhatsApp, la app abre WhatsApp con un mensaje
          que incluye tu cédula, el contrato y el monto. Tú decides si lo envías; desde ese momento WhatsApp trata el mensaje según
          su propia política.
        </p>
      </section>
      <section>
        <h2>Para qué usamos los datos</h2>
        <p>
          Usamos tus datos para identificarte, mostrarte el estado de tu financiamiento, emitir recibos y atender tus pagos. No
          vendemos tus datos ni los compartimos con terceros para publicidad. Solo los compartimos cuando la ley o una autoridad
          competente lo exija, o con proveedores que nos ayudan a operar el servicio bajo obligación de confidencialidad:
          [PROVEEDORES, por ejemplo alojamiento y respaldos].
        </p>
      </section>
      <section>
        <h2>Seguridad y conservación</h2>
        <p>
          Los datos viajan cifrados (HTTPS) entre la app y nuestros servidores. El acceso está limitado al personal autorizado.
          Conservamos los datos de tus contratos y pagos mientras el financiamiento esté vigente y durante [PLAZO] después, por
          obligaciones legales, contables y fiscales.
        </p>
      </section>
      <section>
        <h2>Tus derechos</h2>
        <p>
          Según la Ley 172-13 sobre protección de datos personales, puedes pedir acceso, corrección o eliminación de tus datos. Para
          eliminar tu cuenta de la app sigue los pasos en{" "}
          <Link href="/eliminar-cuenta" className="text-accent hover:underline">Eliminar mi cuenta</Link>. Para cualquier otra solicitud
          escríbenos a kredimaxrd@gmail.com.
        </p>
      </section>
      <section>
        <h2>Menores de edad</h2>
        <p>La app es solo para clientes mayores de edad con un contrato vigente o terminado con KrediMax.</p>
      </section>
      <section>
        <h2>Cambios</h2>
        <p>Si cambiamos esta política, publicaremos la nueva versión en esta página con su fecha.</p>
      </section>
    </PublicInformationPage>
  );
}
