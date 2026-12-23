import Sidebar from '@/components/Sidebar';

export default function AppShell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Sidebar />

      <main style={{ flexGrow: 1, minWidth: 0 }} className="p-4 pb-5 pb-md-4">
        {children}
      </main>
    </>
  );
}
