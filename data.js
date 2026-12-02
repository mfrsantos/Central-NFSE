// data.js - Operações de dados com Firebase
import { getDatabase, ref, push, onValue, remove, update, get, runTransaction, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-database.js";
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { firebaseConfig } from './config.js';
import { correspondeCompetencia } from './utils.js';

const app = initializeApp(firebaseConfig);
const db = getDatabase(app);
const contasRef = ref(db, 'contas');
const contratosAERef = ref(db, 'contratosAE');

// Falha na auditoria não desfaz a operação já concluída
const registrarAuditoria = async (acao, contaId, detalhe) => {
    try {
        const user = getAuth(app).currentUser;
        if (!user) return;
        await push(ref(db, 'auditoria'), {
            ts: serverTimestamp(),
            uid: user.uid,
            email: user.email || '',
            acao,
            contaId,
            detalhe: String(detalhe || '').slice(0, 500)
        });
    } catch (error) {
        console.warn('Falha ao registrar auditoria:', error);
    }
};

const resumirItem = (item) => item
    ? `${item.tipo || ''} | pedido ${item.pedido || '-'} | ${item.fornecedor || '-'} | valor ${item.valor ?? '-'} | ${item.mes || '-'}`
    : '';

export const carregarDados = (callback, onError) => {
    return onValue(contasRef, (snap) => {
        const data = snap.val();
        callback(data);
    }, (error) => {
        console.error("Erro ao carregar dados:", error);
        if (onError) onError(error);
    });
};

export const carregarContratosAE = (callback, onError) => {
    return onValue(contratosAERef, (snap) => {
        callback(snap.val() || {});
    }, (error) => {
        console.error('Erro ao carregar contratos AE:', error);
        if (onError) onError(error);
    });
};

export const carregarEmails = async () => {
    const snap = await get(ref(db, 'configuracao/emails'));
    return snap.val() || {};
};

export const salvarItem = async (item) => {
    let novoId = null;
    try {
        novoId = (await push(contasRef, item)).key;
    } catch (error) {
        throw new Error('Erro ao salvar item');
    }
    await registrarAuditoria('CRIAR', novoId, resumirItem(item));
};

export const salvarContratoAE = async (contrato) => {
    let novoId = null;
    try {
        novoId = (await push(contratosAERef, contrato)).key;
    } catch (error) {
        throw new Error('Erro ao salvar contrato AE');
    }
    await registrarAuditoria('CRIAR', novoId, `Contrato AE | pedido ${contrato.pedido} | ${contrato.fornecedor}`);
};

export const atualizarContratoAE = async (id, contrato) => {
    try {
        await update(ref(db, `contratosAE/${id}`), contrato);
    } catch (error) {
        throw new Error('Erro ao atualizar contrato AE');
    }
    await registrarAuditoria('ATUALIZAR', id, `Contrato AE | pedido ${contrato.pedido} | ${contrato.fornecedor}`);
};

export const inicializarParcelasAE = async (id, contrato) => {
    try {
        const resultado = await runTransaction(ref(db, `contratosAE/${id}`), (atual) => {
            if (!atual || atual.parcelas) return;
            return { ...atual, ...contrato };
        });
        if (!resultado.committed) throw new Error('O contrato foi removido ou já possui parcelas. Atualize a página.');
    } catch (error) {
        console.error('Falha ao gerar parcelas AE:', error);
        throw new Error('Não foi possível gerar as parcelas. Verifique se o contrato já possui parcelas e atualize a página.');
    }
    await registrarAuditoria('ATUALIZAR', id, `Parcelas geradas | pedido ${contrato.pedido}`);
};

export const atualizarParcelaAE = async (id, competencia, dados) => {
    try {
        await update(ref(db, `contratosAE/${id}/parcelas/${competencia}`), dados);
    } catch (error) {
        console.error('Falha ao atualizar parcela AE:', error);
        throw new Error('Erro ao atualizar parcela AE');
    }
    await registrarAuditoria('ATUALIZAR', id, `Parcela AE ${competencia} | ${JSON.stringify(dados)}`);
};

export const removerContratoAE = async (id) => {
    let anterior = null;
    try {
        anterior = (await get(ref(db, `contratosAE/${id}`))).val();
        await remove(ref(db, `contratosAE/${id}`));
    } catch (error) {
        throw new Error('Erro ao remover contrato AE');
    }
    await registrarAuditoria('EXCLUIR', id, `Contrato AE | pedido ${anterior?.pedido || '-'}`);
};

export const atualizarItem = async (id, campo, valor) => {
    const dados = (typeof campo === 'object' && campo !== null) ? campo : { [campo]: valor };
    try {
        const dataRef = ref(db, `contas/${id}`);
        await update(dataRef, dados);
    } catch (error) {
        throw new Error('Erro ao atualizar item');
    }
    await registrarAuditoria('ATUALIZAR', id, JSON.stringify(dados));
};

export const removerItem = async (id) => {
    let anterior = null;
    try {
        anterior = (await get(ref(db, `contas/${id}`))).val();
        await remove(ref(db, `contas/${id}`));
    } catch (error) {
        throw new Error('Erro ao remover item');
    }
    await registrarAuditoria('EXCLUIR', id, resumirItem(anterior));
};

export const obterItem = async (id) => {
    try {
        const snap = await get(ref(db, `contas/${id}`));
        return snap.val();
    } catch (error) {
        throw new Error('Erro ao obter item');
    }
};

export const verificarPedidoExistente = async (pedido, mes, ano) => {
    try {
        const snap = await get(contasRef);
        const dados = snap.val();
        
        if (!dados) return null;
        
        // Procurar por um item com o mesmo pedido e competência
        for (const [id, item] of Object.entries(dados)) {
            if (item.pedido === pedido && correspondeCompetencia(item, mes, ano)) {
                return item; // Retorna o item encontrado
            }
        }
        
        return null; // Nenhum item encontrado
    } catch (error) {
        throw new Error('Erro ao verificar pedido existente');
    }
};