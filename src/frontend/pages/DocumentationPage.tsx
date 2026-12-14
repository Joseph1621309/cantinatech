import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, Database, FileCode2, ShieldCheck } from 'lucide-react';
import { BrandLogo } from '../components/BrandLogo.tsx';
import { apiRequest } from '../services/api.ts';

interface OpenApiDoc {
  info: { title: string; version: string; description: string };
  paths: Record<string, Record<string, { summary: string; tags?: string[] }>>;
}

export const DocumentationPage: React.FC = () => {
  const [spec, setSpec] = useState<OpenApiDoc | null>(null);

  useEffect(() => {
    void apiRequest<OpenApiDoc>('/openapi.json').then(setSpec).catch(() => {});
  }, []);

  return (
    <div className="min-h-screen bg-[#FFF7F7] px-4 py-8 sm:px-8">
      <div className="max-w-5xl mx-auto space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[#EBDCDC]">
          <BrandLogo size="md" />
          <div className="flex items-center gap-3">
            <a
              href="/api/v1/openapi.json"
              target="_blank"
              rel="noreferrer"
              className="px-3 py-2 rounded-lg border border-[#39877F]/50 bg-[#EAF4F3] text-xs font-semibold text-[#286660]"
            >
              Baixar OpenAPI JSON
            </a>
            <Link
              to="/login"
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#EBDCDC] bg-white text-xs font-semibold text-[#79364F]"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Voltar ao Sistema</span>
            </Link>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-2xl bg-white border border-[#EBDCDC] p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-[#79364F]">
              <Database className="w-4 h-4" />
              <span>Banco Relacional</span>
            </div>
            <p className="text-xs text-[#6A6368] mt-2 leading-relaxed">
              SQLite relacional (`node:sqlite`) com integridade referencial (`PRAGMA foreign_keys = ON`), migrations
              versionadas e transações ACID para pedidos, pagamentos e estoque.
            </p>
          </div>

          <div className="rounded-2xl bg-white border border-[#EBDCDC] p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-[#39877F]">
              <ShieldCheck className="w-4 h-4" />
              <span>Regras de Negócio & RBAC</span>
            </div>
            <p className="text-xs text-[#6A6368] mt-2 leading-relaxed">
              RN01–RN10 validadas no servidor: numeração par exclusiva, código de retirada, bloqueio de cancelamento em
              preparo, baixa única atômica de ficha técnica e controle por perfil.
            </p>
          </div>

          <div className="rounded-2xl bg-white border border-[#EBDCDC] p-5">
            <div className="flex items-center gap-2 text-sm font-bold text-[#C96D83]">
              <FileCode2 className="w-4 h-4" />
              <span>Arquitetura em Camadas</span>
            </div>
            <p className="text-xs text-[#6A6368] mt-2 leading-relaxed">
              Presentation (React + Tailwind + PWA) → API REST `/api/v1` (Express + WebSockets) → Services →
              Repositories → SQLite.
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-white border border-[#EBDCDC] p-6">
          <h1 className="text-lg font-bold text-[#79364F]">Especificação OpenAPI 3.0 — Endpoints REST</h1>
          {!spec ? (
            <p className="text-sm text-[#6A6368] mt-3">Carregando especificação OpenAPI...</p>
          ) : (
            <div className="mt-4 divide-y divide-[#F5F2F1]">
              {Object.entries(spec.paths).map(([path, methods]) =>
                Object.entries(methods).map(([method, meta]) => (
                  <div key={`${method}:${path}`} className="py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-3">
                      <span className="font-mono-tabular font-bold uppercase px-2 py-0.5 rounded bg-[#F7DDE1] text-[#79364F]">
                        {method}
                      </span>
                      <code className="font-mono-tabular text-[#343238]">/api/v1{path}</code>
                    </div>
                    <span className="text-[#6A6368]">{meta.summary}</span>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
