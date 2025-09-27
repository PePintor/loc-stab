const express = require("express");
const mongoose = require("mongoose");
const bodyParser = require("body-parser");
const cors = require("cors");

const app = express();
app.use(cors());
app.use(bodyParser.json());
app.use(express.static("public"));

// Conexão com MongoDB Atlas
mongoose.connect("mongodb+srv://admin:admin@cluster0.upjoekq.mongodb.net/locstab", {
    useNewUrlParser: true,
    useUnifiedTopology: true
});

// Schema do Estabelecimento
const EstabelecimentoSchema = new mongoose.Schema({
    nome: String,
    latitude: Number,
    longitude: Number
});

const Estabelecimento = mongoose.model("Estabelecimento", EstabelecimentoSchema);

// Função para calcular distância entre duas coordenadas
function haversineDistance(lat1, lon1, lat2, lon2) {
    const R = 6371; // Raio da Terra em km
    const φ1 = Number(lat1) * Math.PI / 180;
    const φ2 = Number(lat2) * Math.PI / 180;
    const Δφ = (Number(lat2) - Number(lat1)) * Math.PI / 180;
    const Δλ = (Number(lon2) - Number(lon1)) * Math.PI / 180;

    const a = Math.sin(Δφ / 2) ** 2 +
              Math.cos(φ1) * Math.cos(φ2) *
              Math.sin(Δλ / 2) ** 2;
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

    return R * c;
}

// --------------------- ROTAS ---------------------

// Cadastrar novo estabelecimento (POST)
app.post("/api/estabelecimentos", async (req, res) => {
    try {
        const { nome, latitude, longitude } = req.body;
        const todos = await Estabelecimento.find();

        for (let est of todos) {
            const distancia = haversineDistance(latitude, longitude, est.latitude, est.longitude);
            if (distancia < 2) {
                return res.status(400).json({
                    error: `Não é possível cadastrar. Estabelecimento muito próximo (${distancia.toFixed(2)} km) de "${est.nome}".`
                });
            }
        }

        const novo = new Estabelecimento({ nome, latitude: Number(latitude), longitude: Number(longitude) });
        await novo.save();
        res.json({ message: "Estabelecimento cadastrado com sucesso!" });

    } catch (error) {
        console.error(error);
        res.status(500).json({ error: "Erro ao cadastrar" });
    }
});

// Listar todos os estabelecimentos (GET)
app.get("/api/estabelecimentos", async (req, res) => {
    try {
        const todos = await Estabelecimento.find();
        res.json(todos);
    } catch (error) {
        res.status(500).json({ error: "Erro ao listar estabelecimentos" });
    }
});

// Atualizar estabelecimento existente (PUT)
app.put("/api/estabelecimentos/:id", async (req, res) => {
    try {
        const id = req.params.id;
        const { nome, latitude, longitude } = req.body;

        // Buscar todos os outros estabelecimentos, exceto o que está sendo editado
        const outros = await Estabelecimento.find({ _id: { $ne: id } });

        for (let est of outros) {
            const distancia = haversineDistance(latitude, longitude, est.latitude, est.longitude);
            if (distancia < 2) {
                return res.status(400).json({
                    error: `Não é possível atualizar. Estabelecimento muito próximo (${distancia.toFixed(2)} km) de "${est.nome}".`
                });
            }
        }

        await Estabelecimento.findByIdAndUpdate(id, {
            nome,
            latitude: Number(latitude),
            longitude: Number(longitude)
        });

        res.json({ message: "Estabelecimento atualizado com sucesso!" });

    } catch (error) {
        console.error(error);
        res.status(500).json({ error: "Erro ao atualizar estabelecimento" });
    }
});

// Excluir um estabelecimento pelo ID (Botão deletar)
app.delete("/api/estabelecimentos/:id", async (req, res) => {
    try {
        const id = req.params.id;

        const excluido = await Estabelecimento.findByIdAndDelete(id);

        if (!excluido) {
            return res.status(404).json({ error: "Estabelecimento não encontrado" });
        }

        res.json({ message: "Estabelecimento excluído com sucesso!" });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: "Erro ao excluir estabelecimento" });
    }
});

// ----------------- RELATÓRIOS GEOGRÁFICOS -----------------

// Quantidade de estabelecimentos em raio de 10 km de cada estabelecimento
app.get("/api/relatorio/quantidade-10km", async (req, res) => {
    try {
        const todos = await Estabelecimento.find();
        const resultado = todos.map(est => {
            const proximos = todos.filter(outro => {
                if (outro._id.equals(est._id)) return false;
                const distancia = haversineDistance(est.latitude, est.longitude, outro.latitude, outro.longitude);
                return distancia <= 10;
            });
            return {
                nome: est.nome,
                quantidadeProximos: proximos.length
            };
        });
        res.json(resultado);
    } catch (error) {
        res.status(500).json({ error: "Erro ao gerar relatório" });
    }
});

// Nomes dos estabelecimentos dentro de 5 km de um estabelecimento informado
app.get("/api/relatorio/proximos-5km/:nome", async (req, res) => {
    try {
        const nomeRef = req.params.nome;
        const ref = await Estabelecimento.findOne({ nome: nomeRef });
        if (!ref) return res.status(404).json({ error: "Estabelecimento não encontrado" });

        const todos = await Estabelecimento.find();
        const proximos = todos.filter(est => {
            if (est._id.equals(ref._id)) return false;
            const distancia = haversineDistance(ref.latitude, ref.longitude, est.latitude, est.longitude);
            return distancia <= 5;
        }).map(est => est.nome);

        res.json({ estabelecimento: ref.nome, proximos });
    } catch (error) {
        res.status(500).json({ error: "Erro ao gerar relatório" });
    }
});

// Estabelecimento mais próximo de um ponto de referência (latitude e longitude)
app.get("/api/relatorio/mais-proximo", async (req, res) => {
    try {
        const { lat, lon } = req.query;
        if (!lat || !lon) return res.status(400).json({ error: "Informe latitude e longitude" });

        const todos = await Estabelecimento.find();
        let maisProximo = null;
        let menorDist = Infinity;

        todos.forEach(est => {
            const distancia = haversineDistance(Number(lat), Number(lon), est.latitude, est.longitude);
            if (distancia < menorDist) {
                menorDist = distancia;
                maisProximo = est;
            }
        });

        res.json({
            pontoReferencia: { lat: Number(lat), lon: Number(lon) },
            maisProximo: maisProximo ? maisProximo.nome : null,
            distanciaKm: maisProximo ? menorDist.toFixed(2) : null
        });
    } catch (error) {
        res.status(500).json({ error: "Erro ao gerar relatório" });
    }
});

// Inicia o servidor
app.listen(3000, () => console.log("Servidor rodando em http://localhost:3000"));
