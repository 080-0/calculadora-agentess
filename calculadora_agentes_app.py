
import streamlit as st
import pandas as pd
import math

st.set_page_config(page_title="Calculadora de Agentes CX", layout="centered")

st.title("📞 Calculadora de Agentes - Atendimento Gocase")

st.markdown("""
Este app calcula a quantidade ideal de **agentes de atendimento** por mês, com base nos seguintes parâmetros:
- Ticket Médio: R$200 (fixo)
- Cada agente realiza até 1980 atendimentos/mês (6 janelas simultâneas a cada 40 min, das 8h às 18h, 22 dias úteis)
""")

st.subheader("🔧 Insira os dados mensais")

faturamento = st.number_input("Faturamento do mês (R$)", min_value=0, value=60000000, step=1000000)
contact_rate = st.slider("Contact Rate (%)", min_value=0, max_value=100, value=70)
retencao_bot = st.slider("Retenção BOT (%)", min_value=0, max_value=100, value=78)

# Constantes
ticket_medio = 200
capacidade_agente = 1980

# Cálculos
pedidos = faturamento / ticket_medio
atendimentos = pedidos * (contact_rate / 100) * (1 - (retencao_bot / 100))
agentes_necessarios = math.ceil(atendimentos / capacidade_agente)

st.divider()

st.subheader("📊 Resultados")
st.metric("Pedidos estimados", f"{int(pedidos):,}".replace(",", "."))
st.metric("Atendimentos necessários", f"{int(atendimentos):,}".replace(",", "."))
st.metric("Agentes necessários", f"{agentes_necessarios}")

st.divider()
st.caption("Desenvolvido para o desafio de CX da Gocase ✨")
