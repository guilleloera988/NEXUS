import type { Metadata } from 'next';
import Link from 'next/link';
import { MyData } from '@/components/my-data';
import { PageHeader } from '@/components/ui/primitives';
import { getMessages } from '@/lib/i18n/server';
import { requireMe } from '@/lib/server/access';
import { read } from '@/lib/server/backend';

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getMessages();
  return { title: t.myData.title };
}

export default async function MyDataPage() {
  const me = await requireMe();
  const [{ t, locale }, data] = await Promise.all([getMessages(), read<Record<string, unknown>>('sp_export_my_data')]);
  return (
    <>
      <PageHeader kicker={t.nav.profile} title={t.myData.title} subtitle={t.myData.subtitle} actions={<Link href="/profile" className="btn-outline">{t.common.back}</Link>} />
      <MyData data={data} university={me.university?.name} name={me.profile.full_name} t={t} locale={locale} />
    </>
  );
}
