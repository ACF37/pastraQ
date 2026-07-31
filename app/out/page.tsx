type OutPageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function OutPage({ searchParams }: OutPageProps) {
  const params = await searchParams;
  const candidate = Array.isArray(params.to) ? params.to[0] : params.to;
  const fromCandidate = Array.isArray(params.from) ? params.from[0] : params.from;
  const returnTo = fromCandidate?.startsWith("/") && !fromCandidate.startsWith("//") ? fromCandidate : "/";
  let destination: URL | null = null;

  if (candidate) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol === "http:" || parsed.protocol === "https:") destination = parsed;
    } catch {
      destination = null;
    }
  }

  return (
    <main className="quality-16">
      <center>
        <br /><br />
        <table border={1} cellPadding={16} cellSpacing={2} width={640}>
          <tbody>
            <tr><th>■ pastraQ 外部リンク確認</th></tr>
            <tr>
              <td>
                {destination ? (
                  <>
                    <p><big><b>{destination.hostname}</b> に飛ぼうとしています。</big></p>
                    <p>よろしいですか？</p>
                    <hr />
                    <p>移動先：<code>{destination.toString()}</code></p>
                    <p>
                      <a href={destination.toString()} rel="noreferrer" referrerPolicy="no-referrer">［はい、移動します］</a>
                      　｜　<a href={returnTo}>［いいえ、前のページへ戻ります］</a>
                    </p>
                  </>
                ) : (
                  <>
                    <p><b>移動先URLが不正です。</b></p>
                    <p><a href={returnTo}>［前のページへ戻ります］</a></p>
                  </>
                )}
              </td>
            </tr>
          </tbody>
        </table>
      </center>
      <a className="out-secret-link" href="https://youtu.be/L0tcMxp8Iy8" rel="noreferrer" referrerPolicy="no-referrer" aria-label="隠しリンク">★</a>
    </main>
  );
}
