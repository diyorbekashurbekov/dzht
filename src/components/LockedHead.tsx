import { CopyMail } from "./CopyMail";

/** Рұқсаты жоқ оқушыға: не істеу керегі және қай Gmail-ді айту керегі. */
export function LockedHead({ email, contactUrl }: { email: string; contactUrl: string }) {
  return (
    <section className="locked-head">
      <h1>Курс сізге әлі ашылмаған</h1>
      <p>
        Мұғалім сабақтарды осы Gmail арқылы ашады: <span className="locked-head__mail">{email}</span>
      </p>
      {contactUrl ? (
        <a className="btn btn--primary" href={contactUrl} target="_blank" rel="noopener noreferrer">
          Мұғалімге жазу
        </a>
      ) : (
        <CopyMail email={email} />
      )}
    </section>
  );
}
