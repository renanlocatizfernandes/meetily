pub const MAX_ITEMS: usize = 2;
pub const MAX_WORDS: usize = 25;
/// The origin the model wrote for an item is a short label, not a sentence.
pub const MAX_ORIGIN_CHARS: usize = 60;

/// Origin labels as the model wrote them, parallel to the three lists.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ClaimedOrigins {
    pub perguntas: Vec<Option<String>>,
    pub respostas: Vec<Option<String>>,
    pub contexto: Vec<Option<String>>,
}

impl ClaimedOrigins {
    pub fn get(&self, section: &str, index: usize) -> Option<&str> {
        let list = match section {
            "perguntas" => &self.perguntas,
            "respostas" => &self.respostas,
            "contexto" => &self.contexto,
            _ => return None,
        };
        list.get(index).and_then(|origin| origin.as_deref())
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct AssistLists {
    pub perguntas: Vec<String>,
    pub respostas: Vec<String>,
    pub contexto: Vec<String>,
    /// Optional `origem` of each item. Plain string items have none.
    pub origens: ClaimedOrigins,
}

/// Trims an origin label and drops an empty one.
pub fn clean_origin(raw: &str) -> Option<String> {
    let label: String = raw.split_whitespace().collect::<Vec<_>>().join(" ").chars().take(MAX_ORIGIN_CHARS).collect();
    let label = label.trim().to_string();
    (!label.is_empty()).then_some(label)
}

pub fn limit_words(text: &str, max_words: usize) -> String {
    let mut out = String::new();
    for (index, word) in text.split_whitespace().enumerate() {
        if index >= max_words {
            break;
        }
        if index > 0 {
            out.push(' ');
        }
        out.push_str(word);
    }
    out
}

fn string_item(value: &serde_json::Value) -> Option<(String, Option<String>)> {
    let (text, origin) = match value {
        serde_json::Value::String(text) => (text.clone(), None),
        serde_json::Value::Object(object) => (
            object
                .get("text")
                .or_else(|| object.get("texto"))
                .and_then(serde_json::Value::as_str)
                .unwrap_or("")
                .to_string(),
            object
                .get("origem")
                .or_else(|| object.get("origin"))
                .or_else(|| object.get("fonte"))
                .and_then(serde_json::Value::as_str)
                .and_then(clean_origin),
        ),
        _ => return None,
    };
    let limited = limit_words(text.trim(), MAX_WORDS);
    if limited.is_empty() {
        None
    } else {
        Some((limited, origin))
    }
}

fn string_list(value: &serde_json::Value) -> Option<(Vec<String>, Vec<Option<String>>)> {
    // Small models sometimes write one item without the list, or null.
    let single;
    let array = match value {
        serde_json::Value::Array(array) => array,
        serde_json::Value::Null => return Some((Vec::new(), Vec::new())),
        serde_json::Value::String(_) | serde_json::Value::Object(_) => {
            single = vec![value.clone()];
            &single
        }
        _ => return None,
    };
    let mut items = Vec::new();
    let mut origins = Vec::new();
    for entry in array {
        if let Some((text, origin)) = string_item(entry) {
            items.push(text);
            origins.push(origin);
        }
        if items.len() == MAX_ITEMS {
            break;
        }
    }
    Some((items, origins))
}

/// Drops commas right before a closing bracket (`[1, 2,]`), outside strings.
fn without_trailing_commas(text: &str) -> String {
    let chars: Vec<char> = text.chars().collect();
    let mut out = String::with_capacity(text.len());
    let mut in_string = false;
    let mut escaped = false;
    for (index, &ch) in chars.iter().enumerate() {
        if in_string {
            out.push(ch);
            if escaped {
                escaped = false;
            } else if ch == '\\' {
                escaped = true;
            } else if ch == '"' {
                in_string = false;
            }
            continue;
        }
        if ch == '"' {
            in_string = true;
        } else if ch == ',' {
            let next = chars[index + 1..].iter().find(|next| !next.is_whitespace());
            if matches!(next, Some(']') | Some('}')) {
                continue;
            }
        }
        out.push(ch);
    }
    out
}

/// The first JSON object of the text. When the model stopped before closing
/// it (token limit), the object is cut after its last complete value and
/// closed, so the items already written are kept.
fn candidates(text: &str) -> Vec<String> {
    let Some(start) = text.find('{') else { return Vec::new() };
    let body = &text[start..];
    let mut stack: Vec<char> = Vec::new();
    let mut in_string = false;
    let mut escaped = false;
    // Byte end and open brackets after each complete value.
    let mut checkpoints: Vec<(usize, Vec<char>)> = Vec::new();
    for (index, ch) in body.char_indices() {
        let end = index + ch.len_utf8();
        if in_string {
            if escaped {
                escaped = false;
            } else if ch == '\\' {
                escaped = true;
            } else if ch == '"' {
                in_string = false;
                checkpoints.push((end, stack.clone()));
            }
            continue;
        }
        match ch {
            '"' => in_string = true,
            '{' | '[' => stack.push(ch),
            '}' | ']' => {
                stack.pop();
                if stack.is_empty() {
                    return vec![body[..end].to_string()];
                }
                checkpoints.push((end, stack.clone()));
            }
            _ => {}
        }
    }
    checkpoints
        .into_iter()
        .rev()
        .take(64)
        .map(|(end, open)| {
            let mut closed = body[..end].trim_end().trim_end_matches(',').to_string();
            for bracket in open.iter().rev() {
                closed.push(if *bracket == '{' { '}' } else { ']' });
            }
            closed
        })
        .collect()
}

fn parse_object(raw: &str) -> Option<serde_json::Map<String, serde_json::Value>> {
    let cleaned = raw.trim().trim_start_matches("```json").trim_start_matches("```");
    let cleaned = without_trailing_commas(cleaned.trim().trim_end_matches("```").trim());
    candidates(&cleaned).into_iter().find_map(|candidate| {
        match serde_json::from_str::<serde_json::Value>(&candidate).ok()? {
            serde_json::Value::Object(object) => Some(object),
            _ => None,
        }
    })
}

/// Parses the JSON object of the three lists. Commas before a closing
/// bracket, a missing end (the model ran out of tokens), a key in another
/// case and a lone item instead of a list are tolerated; anything else is
/// discarded (`None`).
pub fn parse_assist_json(raw: &str) -> Option<AssistLists> {
    let object = parse_object(raw)?;
    let empty = serde_json::Value::Array(Vec::new());
    let field = |name: &str| {
        object
            .iter()
            .find(|(key, _)| key.trim().to_lowercase() == name)
            .map(|(_, value)| value)
            .unwrap_or(&empty)
    };
    let (perguntas, perguntas_origem) = string_list(field("perguntas"))?;
    let (respostas, respostas_origem) = string_list(field("respostas"))?;
    let (contexto, contexto_origem) = string_list(field("contexto"))?;
    Some(AssistLists {
        perguntas,
        respostas,
        contexto,
        origens: ClaimedOrigins {
            perguntas: perguntas_origem,
            respostas: respostas_origem,
            contexto: contexto_origem,
        },
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_fenced_json_and_enforces_limits() {
        let raw = r#"Aqui está:
```json
{"perguntas":["Uma pergunta curta?","Segunda?","Terceira que deve cair"],"respostas":[],"contexto":["Um termo com palavras demais um dois tres quatro cinco seis sete oito nove dez onze doze treze quatorze quinze dezesseis dezessete dezoito dezenove vinte vinteum vintedois vintetres vintequatro vintecinco vinteséis extra"],"extra":true}
```
"#;
        let parsed = parse_assist_json(raw).expect("json");
        assert_eq!(parsed.perguntas, vec!["Uma pergunta curta?", "Segunda?"]);
        assert!(parsed.respostas.is_empty());
        assert_eq!(parsed.contexto.len(), 1);
        assert_eq!(parsed.contexto[0].split_whitespace().count(), MAX_WORDS);
        assert!(!parsed.contexto[0].contains("extra"));
    }

    #[test]
    fn discards_invalid_output() {
        assert!(parse_assist_json("sem json").is_none());
        assert!(parse_assist_json("{\"perguntas\":7,\"respostas\":[],\"contexto\":[]}").is_none());
        assert!(parse_assist_json("[\"lista solta\"]").is_none());
        assert!(parse_assist_json("").is_none());
    }

    #[test]
    fn object_items_carry_an_optional_origin() {
        let raw = r#"{"perguntas":["Qual é o prazo?"],"respostas":[{"texto":"Para a Ana: sexta."}],"contexto":[{"texto":"SLA é o acordo de nível de serviço.","origem":"  glossário "},{"text":"Ficou pendente a proposta.","origin":"reunião de 12/11"}]}"#;
        let parsed = parse_assist_json(raw).expect("json");
        assert_eq!(parsed.perguntas, vec!["Qual é o prazo?"]);
        assert_eq!(parsed.respostas, vec!["Para a Ana: sexta."]);
        assert_eq!(parsed.contexto.len(), 2);
        assert_eq!(parsed.origens.get("perguntas", 0), None);
        assert_eq!(parsed.origens.get("respostas", 0), None);
        assert_eq!(parsed.origens.get("contexto", 0), Some("glossário"));
        assert_eq!(parsed.origens.get("contexto", 1), Some("reunião de 12/11"));
        assert_eq!(parsed.origens.get("contexto", 2), None);
        assert_eq!(parsed.origens.get("outra", 0), None);
        // A non-string or empty origin is ignored, the item stays.
        let odd = parse_assist_json(r#"{"contexto":[{"texto":"Um termo.","origem":7},{"texto":"Outro termo.","origem":"   "}]}"#).unwrap();
        assert_eq!(odd.contexto.len(), 2);
        assert_eq!(odd.origens.contexto, vec![None, None]);
        assert_eq!(clean_origin(&"x".repeat(200)).unwrap().chars().count(), MAX_ORIGIN_CHARS);
    }

    #[test]
    fn tolerates_what_small_models_get_wrong() {
        let trailing = parse_assist_json(r#"{"perguntas":["Qual o prazo?",],"respostas":[],"contexto":[],}"#).unwrap();
        assert_eq!(trailing.perguntas, vec!["Qual o prazo?"]);

        // Cut by the token limit in the middle of the second item.
        let cut = parse_assist_json(r#"{"perguntas":["Qual o prazo?"],"contexto":["SLA é o acordo de nível de serviço.","Na reunião de 12"#).unwrap();
        assert_eq!(cut.perguntas, vec!["Qual o prazo?"]);
        assert_eq!(cut.contexto, vec!["SLA é o acordo de nível de serviço."]);

        let lone = parse_assist_json(r#"{"Perguntas":"Quem aprova?","respostas":null,"contexto":[]}"#).unwrap();
        assert_eq!(lone.perguntas, vec!["Quem aprova?"]);
        assert!(lone.respostas.is_empty());

        // A second object or text after the first one does not spoil it.
        let twice = parse_assist_json(r#"{"perguntas":["A?"],"respostas":[],"contexto":[]} e também {"x":1}"#).unwrap();
        assert_eq!(twice.perguntas, vec!["A?"]);

        // Braces and commas inside strings are text.
        let inner = parse_assist_json(r#"{"contexto":["Usa {chaves}, e vírgulas,]"]}"#).unwrap();
        assert_eq!(inner.contexto, vec!["Usa {chaves}, e vírgulas,]"]);
    }

    #[test]
    fn accepts_an_empty_valid_object() {
        let parsed = parse_assist_json("{\"perguntas\":[],\"respostas\":[],\"contexto\":[]}").unwrap();
        assert!(parsed.perguntas.is_empty());
    }
}
