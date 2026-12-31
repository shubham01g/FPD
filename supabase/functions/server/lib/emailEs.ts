// The Spanish of every email members, their contacts and partners receive
// (emailLanguage.ts explains how it is used; emailTranslations.test.ts renders them
// all and fails when a sentence is missing). Formal "usted", same terms as the
// website's src/app/i18n/lang/es.json.
//
// {name}, {x}… are names or a person's words and stay as they are. {date},
// {role}, {how}, {mode}, {product}, {period}, {scope} and {kind} are ours and
// go through `values` below. <1>…</1> is bold text or a link.
import type { EmailLanguage } from "./emailLanguage.ts";

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const DAYS: Record<string, string> = { Mon: "lunes", Tue: "martes", Wed: "miércoles", Thu: "jueves", Fri: "viernes", Sat: "sábado", Sun: "domingo" };
const month = (s: string) => MONTHS[["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"].indexOf(s.slice(0, 3).toLowerCase())];

/** "Jan 5, 2027", "Mon, Jan 5" or "Tue, 05 Jan 2027 15:00:00 UTC" in Spanish. */
export function esDate(s: string): string | null {
  let m = /^(?:([A-Z][a-z]{2}), )?([A-Z][a-z]+) (\d{1,2})(?:, (\d{4}))?$/.exec(s);
  if (m && month(m[2])) return `${m[1] ? `${DAYS[m[1]]}, ` : ""}${Number(m[3])} de ${month(m[2])}${m[4] ? ` de ${m[4]}` : ""}`;
  m = /^([A-Z][a-z]{2}), (\d{1,2}) ([A-Z][a-z]{2}) (\d{4}) (\d{2}:\d{2}):\d{2} (?:GMT|UTC)$/.exec(s);
  return m && month(m[3]) ? `${DAYS[m[1]]}, ${Number(m[2])} de ${month(m[3])} de ${m[4]} a las ${m[5]} UTC` : null;
}

export const ES_ID_TYPES: Record<string, string> = {
  "Driver's License": "Licencia de conducir", "Passport": "Pasaporte", "Social Security Card": "Tarjeta de Seguro Social",
  "Birth Certificate": "Acta de nacimiento", "Military ID": "Identificación militar", "Medicare Card": "Tarjeta de Medicare",
  "Medicaid Card": "Tarjeta de Medicaid", "Health Insurance Card": "Tarjeta de seguro médico", "Dental Insurance Card": "Tarjeta de seguro dental",
  "Vision Insurance Card": "Tarjeta de seguro de la vista", "Work / Employee ID": "Identificación de trabajo o empleado",
  "Student ID": "Identificación de estudiante", "Green Card / Permanent Resident": "Green Card / Residente permanente",
  "Voter Registration": "Registro de votante", "Vehicle Registration": "Registro del vehículo", "Concealed Carry Permit": "Permiso de portación oculta",
  "Professional License": "Licencia profesional", "Other": "Otro documento",
};

const pick = (list: Record<string, string>) => (s: string) => list[s] ?? null;
const SCOPE: Record<string, string> = {
  "Upload and organize documents in my Digital File Cabinet": "subir y organizar documentos en su Archivador Digital",
  "Enter and update records (assets, contacts, medical, financial) on my behalf": "ingresar y actualizar registros (bienes, contactos, médicos, financieros) en su nombre",
  "Help set up my Legacy and Guardian Contacts": "ayudarle a configurar sus Contactos de Legado y Guardianes",
};

/** The calendar file a White Glove client gets. */
export const ES_CALENDAR = { title: "Final Pass Down — sesión de White Glove", phone: "Teléfono", about: (name: string, url: string | null) => `Con ${name}.${url ? ` Enlace: ${url}` : ""}` };

export const ES_EMAIL_FRAME = {
  questions: (link: string) => `¿Tiene preguntas? Responda a este correo o escriba a ${link}.`,
  englishBelow: "English version below.",
};

export const ES_EMAIL: EmailLanguage = {
  values: {
    date: esDate,
    role: pick({ "Legacy Contact": "Contacto de Legado", "Guardian Contact": "Contacto Guardián" }),
    mode: pick({ "a video call": "videollamada", "a phone call": "llamada telefónica", "an in-person visit": "visita en persona" }),
    how: pick({ "a video call": "una videollamada", "a phone call": "una llamada telefónica", "an in-person visit": "una visita en persona" }),
    kind: pick({ "a video message": "un mensaje en video", "a voice message": "un mensaje de voz", "a letter": "una carta" }),
    period: (s) => { const m = /^([A-Z][a-z]+) (\d{4})$/.exec(s); return m && month(m[1]) ? `${month(m[1])} de ${m[2]}` : null; },
    product: (s) => {
      if (s === "Disaster Recovery Protection") return "Protección de Recuperación ante Desastres";
      const m = /^([Yy])our (.*?) ?plan$/.exec(s);
      return m ? `${m[1] === "Y" ? "Su" : "su"} plan${m[2] ? ` ${m[2]}` : ""}` : null;
    },
    scope: (s) => { const all = s.split("; ").map((x) => SCOPE[x]); return all.every(Boolean) ? all.join("; ") : null; },
  },
  rules: [
    // Every email
    ["Dear there,", "Hola:"],
    ["Hi there,", "Hola:"],
    ["Dear {name},", "Estimado/a {name}:"],
    ["Hi {name},", "Hola, {name}:"],
    ["Or open this link: {link}", "O abra este enlace: {link}"],
    ["Questions? Reply to this email.", "¿Tiene preguntas? Responda a este correo."],
    ["If you did not ask for this, reply to this email straight away.", "Si usted no pidió esto, responda a este correo de inmediato."],
    ["Open Final Pass Down", "Abrir Final Pass Down"],
    ["<1>Reason:</1> {x}", "<1>Motivo:</1> {x}"],

    // Sign-in code
    ["{code} is your Final Pass Down verification code", "{code} es su código de verificación de Final Pass Down"],
    ["Your verification code", "Su código de verificación"],
    ["Enter this code in Final Pass Down to confirm it's you.", "Escriba este código en Final Pass Down para confirmar que es usted."],
    ["This code expires in {n} minutes and can only be used once.", "Este código vence en {n} minutos y solo se puede usar una vez."],
    ["If you didn't try to sign in, someone may know your password. Change it right away.", "Si usted no intentó iniciar sesión, es posible que alguien conozca su contraseña. Cámbiela de inmediato."],

    // Vault passphrase reset
    ["Reset your vault passphrase", "Restablezca la frase de acceso de su bóveda"],
    ["Someone — hopefully you — asked to reset the vault passphrase on your Final Pass Down account.", "Alguien, esperamos que usted, pidió restablecer la frase de acceso de la bóveda de su cuenta de Final Pass Down."],
    ["Resetting permanently erases the passwords saved in Password Manager and Auto Pay &amp; Subs. Nobody can recover them, including us. Titles, usernames, amounts and dates are kept, and you will choose a new passphrase.",
      "Al restablecerla se borran definitivamente las contraseñas guardadas en el Gestor de contraseñas y en Pagos automáticos y suscripciones. Nadie puede recuperarlas, ni siquiera nosotros. Los títulos, nombres de usuario, montos y fechas se conservan, y usted elegirá una nueva frase de acceso."],
    ["Reset vault passphrase", "Restablecer la frase de acceso"],
    ["This link works once, expires in {n} minutes, and only works while you are signed in to Final Pass Down. If you didn't ask for this, ignore this email — nothing changes.",
      "Este enlace funciona una sola vez, vence en {n} minutos y solo sirve mientras tenga la sesión iniciada en Final Pass Down. Si usted no lo pidió, ignore este correo: nada cambia."],

    // Contact invitations
    ["{name} named you as their {role}: please accept or decline", "{name} le nombró su {role}: acepte o rechace la invitación"],
    ["You've been named a {role}", "Se le nombró {role}"],
    ["{name} has named you as their {role} on Final Pass Down.", "{name} le nombró su {role} en Final Pass Down."],
    ["A Legacy Contact is the person trusted to receive access to their vault after their passing. Nothing is shared with you today.",
      "Un Contacto de Legado es la persona de confianza que recibirá acceso a la bóveda del titular cuando este fallezca. Hoy no se comparte nada con usted."],
    ["A Guardian Contact is someone trusted with view-only access to the folders they choose to share, such as medical or household records.",
      "Un Contacto Guardián es una persona de confianza que puede ver, sin modificar, las carpetas que el titular decida compartir, como los registros médicos o del hogar."],
    ["Do you accept this invitation?", "¿Acepta esta invitación?"],
    ["Yes, I accept", "Sí, acepto"],
    ["No, I decline", "No, rechazo la invitación"],
    ["<1>If you accept:</1> we put security first. After pressing Yes you sign in (or create a free sign-in) with this email address and verify your identity with a quick scan of your photo ID (passport, driving licence or national ID card) and a selfie, through our verification partner Didit. If we verified you before, it's only the selfie. Then you confirm that you accept. Please verify right away: you have <2>{n} days</2> from this email to finish, or the invitation is cancelled. You must be 18 or older to accept.",
      "<1>Si acepta:</1> la seguridad es lo primero. Después de pulsar «Sí», inicie sesión (o cree un acceso gratuito) con esta dirección de correo y verifique su identidad con un escaneo rápido de su documento con foto (pasaporte, licencia de conducir o documento nacional de identidad) y una selfie, a través de Didit, nuestro socio de verificación. Si ya le verificamos antes, solo necesita la selfie. Después confirme que acepta. Haga la verificación cuanto antes: tiene <2>{n} días</2> desde este correo para terminar, o la invitación se cancelará. Debe tener 18 años o más para aceptar."],
    ["Either way, {name} is told your answer, and it is kept on record.", "En cualquier caso, se comunicará su respuesta a {name} y quedará registrada."],
    ["These buttons work for {n} days. If you don't know {name}, choose \"No, I decline\" or ignore this email.", "Estos botones funcionan durante {n} días. Si no conoce a {name}, elija «No, rechazo la invitación» o ignore este correo."],
    ["Accept link: {link}", "Enlace para aceptar: {link}"],

    ["{name} accepted your {role} invitation", "{name} aceptó su invitación como {role}"],
    ["{name} declined your {role} invitation", "{name} rechazó su invitación como {role}"],
    ["{name} withdrew from your {role} invitation", "{name} se retiró de su invitación como {role}"],
    ["{name} accepted your invitation", "{name} aceptó su invitación"],
    ["{name} declined your invitation", "{name} rechazó su invitación"],
    ["{name} withdrew from your invitation", "{name} se retiró de su invitación"],
    ["{name} accepted your invitation to be your {role} on {date}.", "{name} aceptó su invitación para ser su {role} el {date}."],
    ["{name} declined your invitation to be your {role} on {date}.", "{name} rechazó su invitación para ser su {role} el {date}."],
    ["{name} withdrew from your invitation to be your {role} on {date}.", "{name} se retiró de su invitación para ser su {role} el {date}."],
    ["They verified their identity with Didit before accepting, so they are now your verified {role}.", "Verificó su identidad con Didit antes de aceptar, así que ya es su {role} con identidad verificada."],
    ["Their answer is saved on the contact, and they are now linked to your account.", "Su respuesta quedó guardada en el contacto, que ahora está vinculado a la cuenta de usted."],
    ["They now have {n} days to verify their identity with a photo ID and selfie. We'll tell you when they've finished, or if the invitation is cancelled because they didn't.",
      "Ahora tiene {n} días para verificar su identidad con un documento con foto y una selfie. Le avisaremos cuando termine, o si la invitación se cancela porque no lo hizo."],
    ["You can name someone else, or send the invitation again if they change their mind.", "Puede nombrar a otra persona, o volver a enviar la invitación si cambia de opinión."],
    ["Open Legacy Contacts", "Abrir Contactos de Legado"],
    ["Open Guardian Contacts", "Abrir Contactos Guardianes"],
    ["Every answer is kept in your contact's history.", "Cada respuesta se conserva en el historial de su contacto."],

    ["{name} is verified as your {role}", "Se verificó la identidad de {name}, su {role}"],
    ["{name} is verified", "Se verificó la identidad de {name}"],
    ["{name} passed the identity check and is now your verified {role}.", "{name} superó la verificación de identidad y ya es su {role} con identidad verificada."],

    ["Your invitation to {name} was cancelled", "Se canceló su invitación a {name}"],
    ["Invitation cancelled", "Invitación cancelada"],
    ["{name} didn't verify their identity and accept your invitation to be your {role} within {n} days, so the invitation was cancelled.",
      "{name} no verificó su identidad ni aceptó su invitación para ser su {role} en el plazo de {n} días, así que la invitación se canceló."],
    ["You can send the invitation again from your contacts, or name someone else.", "Puede volver a enviar la invitación desde sus contactos o nombrar a otra persona."],

    ["Reminder: verify your identity", "Recordatorio: verifique su identidad"],
    ["Please finish your identity check", "Termine su verificación de identidad"],
    ["You accepted {name}'s invitation to be their {role}. To finish, verify your identity with a photo ID and a selfie, or only the selfie if we verified you before. It takes about two minutes.",
      "Usted aceptó la invitación de {name} para ser su {role}. Para terminar, verifique su identidad con un documento con foto y una selfie, o solo la selfie si ya le verificamos antes. Toma unos dos minutos."],
    ["{name} named you as their {role}. To accept, sign in, verify your identity with a photo ID and a selfie (about two minutes), or only the selfie if we verified you before, then confirm. This link replaces the one in the first email.",
      "{name} le nombró su {role}. Para aceptar, inicie sesión, verifique su identidad con un documento con foto y una selfie (unos dos minutos), o solo la selfie si ya le verificamos antes, y luego confirme. Este enlace sustituye al del primer correo."],
    ["This is the last day. If it isn't done by tomorrow, the invitation is cancelled.", "Este es el último día. Si no lo hace antes de mañana, la invitación se cancelará."],
    ["You have {n} days left. After that the invitation is cancelled.", "Le quedan {n} días. Después de ese plazo, la invitación se cancelará."],
    ["Verify my identity", "Verificar mi identidad"],

    // ID reviewed by our team
    ["Your ID was verified", "Su documento de identidad fue verificado"],
    ["Your identity check as a contact for {name} on Final Pass Down was approved.", "Se aprobó su verificación de identidad como contacto de {name} en Final Pass Down."],
    ["Nothing else is needed from you right now.", "Por ahora no necesita hacer nada más."],
    ["Your ID could not be verified", "No se pudo verificar su documento de identidad"],
    ["We couldn't verify the ID you submitted as a contact for {name} on Final Pass Down.", "No pudimos verificar el documento de identidad que envió como contacto de {name} en Final Pass Down."],
    ["Reply to this email or write to {email} to try again.", "Responda a este correo o escriba a {email} para volver a intentarlo."],
    ["Identity check approved", "Verificación de identidad aprobada"],
    ["Identity check not approved", "Verificación de identidad no aprobada"],
    ["We reviewed your identity check for Emergency Recovery and approved it.", "Revisamos su verificación de identidad para la Recuperación de Emergencia y la aprobamos."],
    ["We reviewed your identity check for your contact invitation and approved it.", "Revisamos su verificación de identidad para su invitación como contacto y la aprobamos."],
    ["We reviewed your identity check for your monthly security check and approved it.", "Revisamos su verificación de identidad para su control de seguridad mensual y la aprobamos."],
    ["We reviewed your identity check on your account and approved it.", "Revisamos la verificación de identidad de su cuenta y la aprobamos."],
    ["We reviewed your identity check for Emergency Recovery and couldn't approve it.", "Revisamos su verificación de identidad para la Recuperación de Emergencia y no pudimos aprobarla."],
    ["We reviewed your identity check for your contact invitation and couldn't approve it.", "Revisamos su verificación de identidad para su invitación como contacto y no pudimos aprobarla."],
    ["We reviewed your identity check for your monthly security check and couldn't approve it.", "Revisamos su verificación de identidad para su control de seguridad mensual y no pudimos aprobarla."],
    ["We reviewed your identity check on your account and couldn't approve it.", "Revisamos la verificación de identidad de su cuenta y no pudimos aprobarla."],
    ["Your Emergency Recovery window opens from now; Disaster Protection shows how long it lasts.", "Su periodo de Recuperación de Emergencia empieza ahora; en Protección ante desastres puede ver cuánto dura."],
    ["One step left: if you haven't accepted the invitation yet, open the link in your latest invitation email again and press \"Yes, I accept\".",
      "Falta un paso: si aún no aceptó la invitación, vuelva a abrir el enlace del último correo de invitación y pulse «Sí, acepto»."],
    ["You don't need to do anything else.", "No necesita hacer nada más."],
    ["This type of document isn't accepted. Please use a passport, driving licence or national ID card.", "Este tipo de documento no se acepta. Use un pasaporte, una licencia de conducir o un documento nacional de identidad."],
    ["You can try again with a valid passport, driving licence or national ID card, or reply to this email if you think this is a mistake.",
      "Puede intentarlo de nuevo con un pasaporte, una licencia de conducir o un documento nacional de identidad vigente, o responder a este correo si cree que es un error."],

    // Legacy claims
    ["Your secure claim link", "Su enlace seguro para la reclamación"],
    ["Legacy access claim", "Reclamación de acceso al legado"],
    ["More documents needed for claim {ref}", "Se necesitan más documentos para la reclamación {ref}"],
    ["More documents needed", "Se necesitan más documentos"],
    ["We are sorry for your loss. You were named as a legacy contact on {name}'s Final Pass Down account. Use the secure link below to submit the documents needed to claim access.",
      "Lamentamos su pérdida. A usted se le nombró contacto de legado en la cuenta de Final Pass Down de {name}. Use el enlace seguro de abajo para enviar los documentos necesarios para solicitar el acceso."],
    ["Our team needs additional documents to continue reviewing your claim ({ref}) on {name}'s Final Pass Down account.",
      "Nuestro equipo necesita más documentos para seguir revisando su reclamación ({ref}) sobre la cuenta de Final Pass Down de {name}."],
    ["Open the claim portal", "Abrir el portal de reclamaciones"],
    ["Add documents", "Agregar documentos"],
    ["This link is unique to you and expires on {date}. Do not share it.", "Este enlace es solo para usted y vence el {date}. No lo comparta."],
    ["Claim reference: {ref}", "Referencia de la reclamación: {ref}"],
    ["Your legacy claim was approved", "Se aprobó su reclamación de legado"],
    ["We reviewed your claim for {name}'s Final Pass Down vault and approved it.", "Revisamos su reclamación sobre la bóveda de Final Pass Down de {name} y la aprobamos."],
    ["Access opens once the Legacy Continuation Fee is settled and activated. We'll email you again with your sign-in details then.",
      "El acceso se abre cuando se pague y active la Tarifa de Continuación del Legado. Entonces le escribiremos de nuevo con los datos para iniciar sesión."],
    ["Questions? Reply to this email to reach our claims team.", "¿Tiene preguntas? Responda a este correo para comunicarse con nuestro equipo de reclamaciones."],
    ["Your legacy claim was not approved", "No se aprobó su reclamación de legado"],
    ["We reviewed your claim for {name}'s Final Pass Down vault and could not approve it.", "Revisamos su reclamación sobre la bóveda de Final Pass Down de {name} y no pudimos aprobarla."],
    ["If you think this is a mistake, reply to this email and our claims team will look at it again.", "Si cree que es un error, responda a este correo y nuestro equipo de reclamaciones la revisará de nuevo."],
    ["A legacy claim was started on your account", "Se inició una reclamación de legado sobre su cuenta"],
    ["{name}, one of your Legacy Contacts, has told Final Pass Down of your passing and started a claim for access to your vault.",
      "{name}, uno de sus Contactos de Legado, comunicó a Final Pass Down que usted falleció e inició una reclamación para acceder a su bóveda."],
    ["Nothing is shared until our team has reviewed official documents.", "No se comparte nada hasta que nuestro equipo haya revisado los documentos oficiales."],
    ["If you are reading this, please reply to this email or write to {email} straight away so we can stop the claim.",
      "Si está leyendo este mensaje, responda a este correo o escriba a {email} de inmediato para que podamos detener la reclamación."],

    ["Your Legacy Vault access is open", "Su acceso a la Bóveda de Legado está abierto"],
    ["Your Legacy Contact access to {name}'s Final Pass Down vault is now open. You can view what they left for you until {date}.",
      "Su acceso como Contacto de Legado a la bóveda de Final Pass Down de {name} ya está abierto. Puede ver lo que le dejó hasta el {date}."],
    ["Open the link below, then sign in to Final Pass Down or create a sign-in. That connects your access to your sign-in, and from then on it is under \"Shared with me\".",
      "Abra el enlace de abajo e inicie sesión en Final Pass Down o cree un acceso. Así su acceso queda vinculado a su inicio de sesión, y a partir de entonces lo encontrará en «Compartido conmigo»."],
    ["Sign in to Final Pass Down with your usual sign-in and open \"Shared with me\".", "Inicie sesión en Final Pass Down como lo hace siempre y abra «Compartido conmigo»."],
    ["Open the Legacy Vault", "Abrir la Bóveda de Legado"],
    ["Saved passwords stay encrypted with the owner's own passphrase and can't be shown yet. Everything else is view-only.",
      "Las contraseñas guardadas siguen cifradas con la frase de acceso del titular y todavía no se pueden mostrar. Todo lo demás es de solo lectura."],

    // Messages to loved ones
    ["{name}, a message from {x}", "{name}, tiene un mensaje de {x}"],
    ["a message from {x}", "Tiene un mensaje de {x}"],
    ["A message for you", "Un mensaje para usted"],
    ["{name} recorded {kind} for you before they passed, and asked Final Pass Down to deliver it to you now.",
      "{name} preparó {kind} para usted antes de fallecer y pidió a Final Pass Down que hiciera la entrega ahora."],
    ["{name} left {kind} for you with Final Pass Down, to be delivered today.", "{name} dejó {kind} para usted en Final Pass Down, para que se le entregue hoy."],
    ["Open the message", "Abrir el mensaje"],
    ["This private link works for {n} days. Please don't forward this email: anyone with the link can open the message.",
      "Este enlace privado funciona durante {n} días. No reenvíe este correo: cualquiera que tenga el enlace puede abrir el mensaje."],

    // Receipts for an accountant
    ["{period} receipts from {name}", "Recibos de {period} de {name}"],
    ["{period} receipts", "Recibos de {period}"],
    ["{name} shared their {period} receipts with you through Final Pass Down: 1 receipt, {x} in total.", "{name} compartió con usted sus recibos de {period} a través de Final Pass Down: 1 recibo, {x} en total."],
    ["{name} shared their {period} receipts with you through Final Pass Down: {n} receipts, {x} in total.", "{name} compartió con usted sus recibos de {period} a través de Final Pass Down: {n} recibos, {x} en total."],
    ["A spreadsheet (CSV) of every receipt is attached.", "Se adjunta una hoja de cálculo (CSV) con todos los recibos."],
    ["The receipt images below can be opened for {n} days.", "Las imágenes de los recibos de abajo se pueden abrir durante {n} días."],
    ["{a} · {b} · ${c}", "{a} · {b} · ${c}"],
    ["Questions about these receipts? Reply to this email to reach {email}.", "¿Tiene preguntas sobre estos recibos? Responda a este correo para comunicarse con {email}."],

    // Billing
    ["Payment failed for {product}", "No se pudo cobrar el pago: {product}"],
    ["Your payment didn't go through", "No se pudo procesar su pago"],
    ["We couldn't take the {x} payment for {product}. Your account stays open while we retry the card over the next few days.",
      "No pudimos cobrar el pago de {x} ({product}). Su cuenta sigue abierta mientras volvemos a intentar el cobro en los próximos días."],
    ["Please update your card so nothing is interrupted.", "Actualice su tarjeta para que nada se interrumpa."],
    ["Update payment method", "Actualizar el método de pago"],
    ["Storage overage payment failed", "No se pudo cobrar el excedente de almacenamiento"],
    ["We couldn't take the {x} storage overage payment. Until it's paid, new uploads are limited to your plan's included storage. Everything already stored is safe.",
      "No pudimos cobrar los {x} del excedente de almacenamiento. Hasta que se pague, solo podrá subir archivos dentro del almacenamiento incluido en su plan. Todo lo que ya guardó está a salvo."],
    ["Pay or update card", "Pagar o actualizar la tarjeta"],
    ["{product} renews on {date}", "{product} se renueva el {date}"],
    ["Disaster Recovery Protection renews on {date}", "Su Protección de Recuperación ante Desastres se renueva el {date}"],
    ["Disaster Recovery Protection renews on {date}, and your card will be charged {x}.", "Su Protección de Recuperación ante Desastres se renueva el {date} y se cobrarán {x} a su tarjeta."],
    ["Upcoming renewal", "Próxima renovación"],
    ["{product} renews on {date}, and your card will be charged {x}.", "{product} se renueva el {date} y se cobrarán {x} a su tarjeta."],
    ["If you'd like to cancel, you can do it any time before then in Usage &amp; Billing → Manage billing. Cancelling stops the renewal; your plan stays active until the end of the current year.",
      "Si desea cancelar, puede hacerlo en cualquier momento antes de esa fecha en Uso y Facturación → Administrar facturación. Al cancelar se detiene la renovación; su plan sigue activo hasta que termine el año en curso."],
    ["Manage billing", "Administrar facturación"],
    ["Final notice: your Final Pass Down vault will be deleted tomorrow", "Último aviso: su bóveda de Final Pass Down se eliminará mañana"],
    ["Final notice: your vault will be deleted tomorrow", "Último aviso: su bóveda se eliminará mañana"],
    ["Your Final Pass Down vault will be deleted on {date}", "Su bóveda de Final Pass Down se eliminará el {date}"],
    ["Your vault is scheduled for deletion", "Está programada la eliminación de su bóveda"],
    ["Your Final Pass Down plan has ended, and your vault has been locked since {date}. As our Privacy Policy explains, a vault that isn't renewed is permanently deleted after a grace period.",
      "Su plan de Final Pass Down terminó y su bóveda está bloqueada desde el {date}. Como explica nuestra Política de privacidad, una bóveda que no se renueva se elimina definitivamente después de un periodo de gracia."],
    ["Your vault and everything in it will be permanently deleted on {date} (tomorrow). This can't be undone.", "Su bóveda y todo su contenido se eliminarán definitivamente el {date} (mañana). Esto no se puede deshacer."],
    ["Your vault and everything in it will be permanently deleted on {date} (in {n} days). This can't be undone.", "Su bóveda y todo su contenido se eliminarán definitivamente el {date} (en {n} días). Esto no se puede deshacer."],
    ["Everything is still there. To keep it, choose a plan before then.", "Todo sigue ahí. Para conservarlo, elija un plan antes de esa fecha."],
    ["Keep my vault", "Conservar mi bóveda"],

    // White Glove
    ["Your White Glove session is booked", "Su sesión de White Glove está reservada"],
    ["{x}, your Final Pass Down specialist, has booked {how} with you for {date} ({n} minutes).", "{x}, especialista de Final Pass Down, reservó {how} con usted para el {date} ({n} minutos)."],
    ["Join the session", "Unirse a la sesión"],
    ["Your specialist will call the phone number on your account.", "Su especialista le llamará al número de teléfono de su cuenta."],
    ["The calendar invite is attached.", "Se adjunta la invitación para su calendario."],
    ["Sessions are billed per 30 minutes to the card saved during White Glove setup. Reply to this email to reach your specialist.",
      "Las sesiones se cobran por cada 30 minutos a la tarjeta guardada durante la configuración de White Glove. Responda a este correo para comunicarse con su especialista."],
    ["Your White Glove session was moved", "Cambió la fecha de su sesión de White Glove"],
    ["{x}, your Final Pass Down specialist, has moved {mode} with you to {date} ({n} minutes).", "{x}, especialista de Final Pass Down, cambió la fecha de su sesión ({mode}): ahora será el {date} ({n} minutos)."],
    ["The updated calendar invite is attached.", "Se adjunta la invitación actualizada para su calendario."],
    ["Your White Glove session was cancelled", "Se canceló su sesión de White Glove"],
    ["{x} cancelled {mode} that was planned for {date}.", "{x} canceló su sesión ({mode}) prevista para el {date}."],
    ["Reply to this email to pick a new time.", "Responda a este correo para elegir una nueva fecha."],
    ["Sent by {x}, your Final Pass Down White Glove specialist. Reply to this email to reach them.", "Enviado por {x}, su especialista de White Glove en Final Pass Down. Responda a este correo para contactarle."],
    ["Please review your White Glove authorization", "Revise su autorización de White Glove"],
    ["Before {x} can upload documents or update records in your Final Pass Down vault, we need your written permission.",
      "Antes de que {x} pueda subir documentos o actualizar registros en su bóveda de Final Pass Down, necesitamos su permiso por escrito."],
    ["It covers: {scope}. You can withdraw it at any time by contacting us.", "Abarca lo siguiente: {scope}. Puede retirarlo en cualquier momento comunicándose con nosotros."],
    ["Review and sign", "Revisar y firmar"],
    ["This link works for {n} days.", "Este enlace funciona durante {n} días."],

    // Emergency Recovery
    ["Verify your identity to open Emergency Recovery", "Verifique su identidad para abrir la Recuperación de Emergencia"],
    ["A Final Pass Down administrator approved temporary emergency access to your vault.", "Un administrador de Final Pass Down aprobó el acceso temporal de emergencia a su bóveda."],
    ["Before it opens, please confirm it's you with a quick identity check: a photo ID and a short selfie, or just a selfie if you've verified before. The access window starts once the check passes.",
      "Antes de que se abra, confirme que es usted con una verificación de identidad rápida: un documento con foto y una breve selfie, o solo una selfie si ya se verificó antes. El periodo de acceso empieza cuando se aprueba la verificación."],
    ["Emergency vault access opened", "Se abrió el acceso de emergencia a la bóveda"],
    ["A Final Pass Down administrator opened a temporary emergency access window on your vault. It is open until an administrator closes it.",
      "Un administrador de Final Pass Down abrió un periodo temporal de acceso de emergencia a su bóveda. Estará abierto hasta que un administrador lo cierre."],
    ["A Final Pass Down administrator opened a temporary emergency access window on your vault. It is open until {date}.",
      "Un administrador de Final Pass Down abrió un periodo temporal de acceso de emergencia a su bóveda. Estará abierto hasta el {date}."],
    ["During this window you can download a full copy of your vault from Disaster Protection, even without the add-on.",
      "Durante este periodo puede descargar una copia completa de su bóveda desde Protección ante desastres, incluso sin el complemento."],
    ["Open my vault", "Abrir mi bóveda"],
    ["Emergency vault access closed", "Se cerró el acceso de emergencia a la bóveda"],
    ["The temporary emergency access window on your vault has been closed by a Final Pass Down administrator.", "Un administrador de Final Pass Down cerró el periodo temporal de acceso de emergencia a su bóveda."],
    ["Emergency Recovery is open", "La Recuperación de Emergencia está abierta"],
    ["Your identity check passed, so your Emergency Recovery window is now open until {date}.", "Se aprobó su verificación de identidad, así que su periodo de Recuperación de Emergencia está abierto hasta el {date}."],
    ["During this window you can download a full copy of your vault from Disaster Protection.", "Durante este periodo puede descargar una copia completa de su bóveda desde Protección ante desastres."],
    ["Open Disaster Protection", "Abrir Protección ante desastres"],

    // Reminders and storage
    ["A reminder from your vault", "Un recordatorio de su bóveda"],
    ["{n} reminders from your vault", "{n} recordatorios de su bóveda"],
    ["Here's what's coming up:", "Esto es lo que se acerca:"],
    ["Open your calendar", "Abrir su calendario"],
    ["You get these because Email notifications are on. Turn them off in Account Settings → Notifications.",
      "Recibe estos correos porque las notificaciones por correo están activadas. Puede desactivarlas en Configuración de la cuenta → Notificaciones."],
    ["Your vault storage is {n}% full", "El almacenamiento de su bóveda está al {n}%"],
    ["You're using {a} GB of the {b} GB your plan includes.", "Está usando {a} GB de los {b} GB que incluye su plan."],
    ["You can free space by removing files you no longer need, or move to a plan with more storage.", "Puede liberar espacio eliminando los archivos que ya no necesite, o cambiar a un plan con más almacenamiento."],
    ["See your storage", "Ver su almacenamiento"],
    ["You get these because Storage Alerts are on. Turn them off in Account Settings → Notifications.",
      "Recibe estos correos porque las Alertas de almacenamiento están activadas. Puede desactivarlas en Configuración de la cuenta → Notificaciones."],
    ["You can turn these emails off in Account Settings → Notifications → Marketing &amp; Product Updates.",
      "Puede desactivar estos correos en Configuración de la cuenta → Notificaciones → Marketing y novedades del producto."],

    // Partners
    ["Your Final Pass Down partner dashboard is ready", "Su panel de socio de Final Pass Down está listo"],
    ["Your partner dashboard is ready", "Su panel de socio está listo"],
    ["{x} is now a Final Pass Down partner. You start on Tier {a}: {b}% of what every member you refer pays for their plan, for as long as they stay subscribed. Your tier rises automatically at 51 and 101 active accounts.",
      "{x} ya es socio de Final Pass Down. Empieza en el nivel {a}: {b}% de lo que paga por su plan cada miembro que usted refiera, mientras mantenga su suscripción. Su nivel sube automáticamente al llegar a 51 y a 101 cuentas activas."],
    ["Your partner dashboard has your referral link, the accounts you've referred, your earnings, your payouts and your company profile.",
      "En su panel de socio encontrará su enlace de referido, las cuentas que ha referido, sus ganancias, sus pagos y el perfil de su empresa."],
    ["Your login", "Sus datos de acceso"],
    ["Email: <1>{x}</1>", "Correo: <1>{x}</1>"],
    ["Temporary password: <1>{x}</1>", "Contraseña temporal: <1>{x}</1>"],
    ["You'll choose your own password the first time you sign in. Keep this email private.", "Elegirá su propia contraseña la primera vez que inicie sesión. No comparta este correo."],
    ["Sign in with <1>{x}</1> and the password you already use for Final Pass Down.", "Inicie sesión con <1>{x}</1> y la contraseña que ya usa en Final Pass Down."],
    ["Open my partner dashboard", "Abrir mi panel de socio"],
    ["You don't need a member account: this sign-in opens your partner dashboard only.", "No necesita una cuenta de miembro: este acceso solo abre su panel de socio."],
    ["Your Partner Program invitation", "Su invitación al Programa de Socios"],
    ["You're invited to join the Final Pass Down Partner Program on behalf of {x}.", "Le invitamos a unirse al Programa de Socios de Final Pass Down en nombre de {x}."],
    ["Open the link below to see how the program works, confirm your organization's details and pay the one-time setup fee. As soon as it's paid we'll email your partner dashboard login to this address: a link and a temporary password. You don't need to create an account.",
      "Abra el enlace de abajo para ver cómo funciona el programa, confirmar los datos de su organización y pagar la tarifa única de configuración. En cuanto se pague, enviaremos a esta dirección los datos de acceso a su panel de socio: un enlace y una contraseña temporal. No necesita crear una cuenta."],
    ["Your one-time setup fee has been waived. Open the link below and confirm your organization's details. We'll then email your partner dashboard login to this address: a link and a temporary password. You don't need to create an account.",
      "Se le eximió de la tarifa única de configuración. Abra el enlace de abajo y confirme los datos de su organización. Después enviaremos a esta dirección los datos de acceso a su panel de socio: un enlace y una contraseña temporal. No necesita crear una cuenta."],
    ["Open my invitation", "Abrir mi invitación"],
    ["Your {x} White Label setup", "Configuración de su marca blanca {x}"],
    ["You've been invited to set up a {x} White Label partnership with Final Pass Down.", "Le invitamos a configurar una asociación de marca blanca {x} con Final Pass Down."],
    ["Open the link below to choose your branding and complete setup.", "Abra el enlace de abajo para elegir su imagen de marca y completar la configuración."],
    ["Start setup", "Empezar la configuración"],
  ],
};
