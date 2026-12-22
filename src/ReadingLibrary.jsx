import { useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronRight,
  ExternalLink,
  FileText,
  Music2,
  Search,
} from 'lucide-react';
import library from '../config/reading-library.json';

export default function ReadingLibrary({ selectedId, onSelect, musicEnabled, onToggleMusic }) {
  const [query, setQuery] = useState('');
  const [section, setSection] = useState('All sections');
  const [browse, setBrowse] = useState(!selectedId);
  const selected = library.documents.find((document) => document.id === selectedId);
  const sections = [...new Set(library.documents.map((document) => document.section))];
  const matches = library.documents.filter(
    (document) =>
      (section === 'All sections' || document.section === section) &&
      `${document.title} ${document.section} ${document.chapter || ''}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  return (
    <div className={`reading-library ${browse ? 'browsing' : 'reading'}`}>
      <aside className="reading-shelf" aria-label="Big Book PDF library">
        <div className="reading-intro">
          <BookOpen size={21} strokeWidth={1.4} />
          <p>
            A little space to reflect.
            <span>Choose from all {library.documents.length} PDFs on A.A.’s Big Book page.</span>
          </p>
        </div>
        <label className="search-box">
          <Search size={16} />
          <input
            aria-label="Search Big Book PDFs"
            placeholder="Find a chapter or section…"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </label>
        <select
          aria-label="Filter PDF sections"
          className="reading-filter"
          value={section}
          onChange={(event) => setSection(event.target.value)}
        >
          <option>All sections</option>
          {sections.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
        <div className="reading-documents">
          {sections.map((group) => {
            const documents = matches.filter((document) => document.section === group);
            return (
              documents.length > 0 && (
                <section key={group}>
                  <h3>{group}</h3>
                  {documents.map((document) => (
                    <button
                      key={document.id}
                      className={`reading-document ${selectedId === document.id ? 'selected' : ''}`}
                      aria-pressed={selectedId === document.id}
                      onClick={() => {
                        onSelect(document.id);
                        setBrowse(false);
                      }}
                    >
                      <span className="document-icon">
                        {document.chapter ? (
                          String(document.chapter).padStart(2, '0')
                        ) : (
                          <FileText size={15} />
                        )}
                      </span>
                      <span>
                        {document.title}
                        <small>Pages {document.pages}</small>
                      </span>
                      <ChevronRight size={14} />
                    </button>
                  ))}
                </section>
              )
            );
          })}
          {!matches.length && (
            <p className="empty-state">No PDFs match that search. Try another title or section.</p>
          )}
        </div>
        <a
          className="reading-source"
          href={library.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          Official A.A. Big Book page <ExternalLink size={12} />
        </a>
      </aside>
      <section className="reading-viewer" aria-label="PDF reading area">
        {selected ? (
          <>
            <div className="reader-toolbar">
              <button className="reader-back" onClick={() => setBrowse(true)}>
                <ArrowLeft size={15} />
                Library
              </button>
              <div>
                <h3>{selected.title}</h3>
                <span>
                  {selected.section} · Pages {selected.pages}
                </span>
              </div>
              <a
                href={selected.url}
                target="_blank"
                rel="noopener noreferrer"
                className="reader-external"
                aria-label="Open official PDF in a new tab"
              >
                <ExternalLink size={16} />
                <span>Open PDF</span>
              </a>
            </div>
            <iframe
              key={selected.id}
              className="pdf-reader"
              src={`${selected.url}#toolbar=1&navpanes=0&view=FitH`}
              title={`${selected.title} — official A.A. PDF`}
              referrerPolicy="no-referrer"
            />
            <p className="reader-help">
              PDF not displaying?{' '}
              <a href={selected.url} target="_blank" rel="noopener noreferrer">
                Read it on aa.org <ExternalLink size={10} />
              </a>
            </p>
          </>
        ) : (
          <div className="reader-empty">
            <span className="book-cover">
              <span>
                ALCOHOLICS
                <br />
                ANONYMOUS
              </span>
              <BookOpen size={43} strokeWidth={1} />
              <small>THE BIG BOOK</small>
            </span>
            <h3>
              Take a seat.
              <br />
              Turn a page.
            </h3>
            <p>Choose a chapter, a personal story, or an introductory section. There’s no rush.</p>
            <span className="reader-quiet">
              <span className="status-dot" />
              Your reading choice isn’t shared with other guests.
            </span>
          </div>
        )}
      </section>
      <div className="reading-footer">
        <p className="reading-attribution">
          Literature provided by Alcoholics Anonymous World Services, Inc. PDFs open directly from
          aa.org. This hall is not affiliated with or endorsed by A.A.
        </p>
        <button
          className={`reader-music ${musicEnabled ? 'enabled' : ''}`}
          onClick={onToggleMusic}
          aria-label={`Turn atrium music ${musicEnabled ? 'off' : 'on'}`}
          aria-pressed={musicEnabled}
        >
          <Music2 size={15} />
          <span>Music {musicEnabled ? 'on' : 'off'}</span>
        </button>
      </div>
    </div>
  );
}
